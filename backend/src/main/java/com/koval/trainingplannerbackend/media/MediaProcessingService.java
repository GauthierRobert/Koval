package com.koval.trainingplannerbackend.media;

import net.coobird.thumbnailator.Thumbnails;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Semaphore;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;


/**
 * Synchronous image-processing pipeline run during upload confirmation:
 * computes a BlurHash placeholder and generates four resolution variants
 * (thumb / small / medium / large) of every confirmed image, uploading each
 * variant to GCS with an immutable cache header.
 *
 * Variants are JPEG quality 80 in v1 (no native deps). WebP can be substituted
 * later by adding the appropriate ImageIO plugin without changing the API.
 *
 * For HEIC originals, the JDK has no built-in decoder — processing fails
 * gracefully with status FAILED, but the original remains usable via its
 * signed URL.
 */
@Service
public class MediaProcessingService {

    private static final Logger log = LoggerFactory.getLogger(MediaProcessingService.class);

    private static final String IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
    private static final String VARIANT_MIME = "image/jpeg";
    private static final float JPEG_QUALITY = 0.80f;
    private static final int BLURHASH_DOWNSAMPLE = 64;
    private static final int BLURHASH_X_COMPONENTS = 4;
    private static final int BLURHASH_Y_COMPONENTS = 3;

    private static final String ORIGINAL_UNREADABLE = "Original could not be read from storage";

    /** Images decoded at once per instance: each full-resolution bitmap can take tens of MB. */
    private static final int MAX_CONCURRENT_DECODES = 2;
    private static final Semaphore DECODE_PERMITS = new Semaphore(MAX_CONCURRENT_DECODES);

    private static final List<VariantSpec> VARIANTS = List.of(
            new VariantSpec("thumb", 240),
            new VariantSpec("small", 480),
            new VariantSpec("medium", 960),
            new VariantSpec("large", 1920)
    );

    private final MediaRepository mediaRepository;
    private final MediaStorageService storage;

    public MediaProcessingService(MediaRepository mediaRepository, MediaStorageService storage) {
        this.mediaRepository = mediaRepository;
        this.storage = storage;
    }

    /**
     * Async entry point used by upload confirmation: re-fetches the Media doc by id (so we don't
     * race on the caller's reference), streams the original from GCS here — off the request
     * thread, and only for images, since other attachments are served as-is — and runs the
     * pipeline on the bounded async pool.
     *
     * <p>Callers should set {@code processingStatus = PENDING} synchronously
     * before invoking this so clients see a PENDING placeholder immediately.
     */
    @Async
    public void processAsync(String mediaId) {
        mediaRepository.findById(mediaId).ifPresent(m -> {
            if (!isImage(m)) {
                process(m, null);
                return;
            }
            InputStream original;
            try {
                original = storage.openReadStream(m.getObjectName());
            } catch (RuntimeException e) {
                log.warn("Could not download media {} for processing: {}", m.getId(), e.getMessage());
                markOriginalUnreadable(m);
                mediaRepository.save(m);
                return;
            }
            try (ReadFailureTrackingInputStream tracked = new ReadFailureTrackingInputStream(original)) {
                processImage(m, () -> tracked, tracked::failed);
            } catch (IOException e) {
                log.debug("Could not close storage stream of media {}: {}", m.getId(), e.getMessage());
            }
        });
    }

    private static boolean isImage(Media media) {
        String contentType = media.getContentType();
        return contentType != null && contentType.startsWith("image/");
    }

    private static void markOriginalUnreadable(Media media) {
        media.setProcessingStatus(MediaProcessingStatus.FAILED);
        media.setProcessingError(ORIGINAL_UNREADABLE);
        media.setProcessedAt(LocalDateTime.now());
    }

    /**
     * Run the pipeline using already-fetched original bytes (so confirmUpload
     * doesn't have to download from GCS twice). Mutates and saves the Media doc.
     */
    public void process(Media media, byte[] originalBytes) {
        // Skip image variant generation for non-image attachments (PDF, docs, etc.).
        // The original is still served verbatim through its signed URL.
        if (!isImage(media)) {
            media.setProcessingStatus(MediaProcessingStatus.READY);
            media.setProcessingError(null);
            media.setProcessedAt(LocalDateTime.now());
            mediaRepository.save(media);
            return;
        }
        processImage(media, () -> new ByteArrayInputStream(originalBytes), () -> false);
    }

    /**
     * Decodes and resizes one image, then saves the Media doc. At most
     * {@link #MAX_CONCURRENT_DECODES} images are decoded at once per instance, so a burst of
     * confirmations cannot hold many full-resolution bitmaps in the heap together.
     *
     * @param originalReadFailed tells whether reading the original from storage failed; such
     *                           a failure ends as "original could not be read from storage"
     */
    private void processImage(Media media, Supplier<InputStream> original, BooleanSupplier originalReadFailed) {
        DECODE_PERMITS.acquireUninterruptibly();
        try {
            decodeAndStore(media, original, originalReadFailed);
        } finally {
            DECODE_PERMITS.release();
        }
        mediaRepository.save(media);
    }

    private void decodeAndStore(Media media, Supplier<InputStream> original, BooleanSupplier originalReadFailed) {
        media.setProcessingStatus(MediaProcessingStatus.PENDING);
        try {
            BoundedImageDecoder.Decoded decoded;
            try {
                InputStream in = original.get();
                decoded = BoundedImageDecoder.decode(in);
                drainQuietly(in);
            } catch (IOException e) {
                if (originalReadFailed.getAsBoolean()) {
                    markOriginalUnreadable(media);
                    return;
                }
                throw new IllegalStateException("Cannot decode image: " + e.getMessage(), e);
            } catch (RuntimeException e) {
                if (originalReadFailed.getAsBoolean()) {
                    markOriginalUnreadable(media);
                    return;
                }
                throw e;
            }
            // ImageIO swallows some stream errors (e.g. while probing the format) and stops
            // before the end of the object, so check the whole read, not only the decode outcome.
            if (originalReadFailed.getAsBoolean()) {
                markOriginalUnreadable(media);
                return;
            }
            if (decoded == null || decoded.image() == null) {
                throw new IllegalStateException(
                        "Unsupported image format: " + media.getContentType());
            }
            BufferedImage source = decoded.image();

            media.setWidth(decoded.width());
            media.setHeight(decoded.height());

            media.setBlurHash(computeBlurHash(source));
            media.setVariants(generateVariants(source, media.getObjectName()));

            media.setProcessingStatus(MediaProcessingStatus.READY);
            media.setProcessingError(null);
            media.setProcessedAt(LocalDateTime.now());
        } catch (Exception e) {
            log.warn("Image processing failed for media {}: {}", media.getId(), e.getMessage());
            media.setProcessingStatus(MediaProcessingStatus.FAILED);
            media.setProcessingError(truncate(e.getMessage(), 500));
            media.setProcessedAt(LocalDateTime.now());
        }
    }

    /** Reads the rest of the original, so a storage failure anywhere in it is noticed. */
    private static void drainQuietly(InputStream in) {
        try {
            in.transferTo(OutputStream.nullOutputStream());
        } catch (IOException | RuntimeException e) {
            // Recorded by the read-failure tracking stream; nothing else to do here.
        }
    }

    private String computeBlurHash(BufferedImage source) throws IOException {
        BufferedImage downsample = Thumbnails.of(source)
                .size(BLURHASH_DOWNSAMPLE, BLURHASH_DOWNSAMPLE)
                .asBufferedImage();
        return BlurHashEncoder.encode(downsample, BLURHASH_X_COMPONENTS, BLURHASH_Y_COMPONENTS);
    }

    private List<MediaVariant> generateVariants(BufferedImage source, String originalObjectName)
            throws IOException {
        String basePath = stripExtension(originalObjectName);
        List<MediaVariant> variants = new ArrayList<>();
        for (VariantSpec spec : VARIANTS) {
            if (spec.targetWidth() >= source.getWidth()) {
                // Don't upscale: smaller variants would be larger than the original.
                continue;
            }
            double scale = (double) spec.targetWidth() / source.getWidth();
            int newWidth = spec.targetWidth();
            int newHeight = (int) Math.round(source.getHeight() * scale);

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            Thumbnails.of(source)
                    .size(newWidth, newHeight)
                    .outputFormat("jpg")
                    .outputQuality(JPEG_QUALITY)
                    .toOutputStream(out);
            byte[] bytes = out.toByteArray();

            String variantObjectName = basePath + "/" + spec.label() + ".jpg";
            storage.uploadObject(variantObjectName, VARIANT_MIME, bytes, IMMUTABLE_CACHE);

            variants.add(new MediaVariant(
                    spec.label(), variantObjectName, VARIANT_MIME,
                    newWidth, newHeight, bytes.length));
        }
        return variants;
    }

    private static String stripExtension(String objectName) {
        int slash = objectName.lastIndexOf('/');
        int dot = objectName.lastIndexOf('.');
        if (dot > slash) {
            return objectName.substring(0, dot);
        }
        return objectName;
    }

    private static String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }

    private record VariantSpec(String label, int targetWidth) {}

    /** Remembers whether the wrapped storage stream failed, so decode errors can be told apart. */
    private static final class ReadFailureTrackingInputStream extends FilterInputStream {
        private boolean failed;

        ReadFailureTrackingInputStream(InputStream in) {
            super(in);
        }

        boolean failed() {
            return failed;
        }

        @Override
        public int read() throws IOException {
            try {
                return super.read();
            } catch (IOException | RuntimeException e) {
                failed = true;
                throw e;
            }
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            try {
                return super.read(b, off, len);
            } catch (IOException | RuntimeException e) {
                failed = true;
                throw e;
            }
        }

        @Override
        public long skip(long n) throws IOException {
            try {
                return super.skip(n);
            } catch (IOException | RuntimeException e) {
                failed = true;
                throw e;
            }
        }
    }
}
