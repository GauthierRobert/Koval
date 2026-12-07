package com.koval.trainingplannerbackend.media;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.SequenceInputStream;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MediaProcessingServiceTest {

    private static final String CACHE = "public, max-age=31536000, immutable";

    @Mock private MediaRepository mediaRepository;
    @Mock private MediaStorageService storage;

    private MediaProcessingService service;

    @BeforeEach
    void setUp() {
        service = new MediaProcessingService(mediaRepository, storage);
    }

    private static byte[] png(int width, int height) throws IOException {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.ORANGE);
        g.fillRect(0, 0, width / 2, height);
        g.setColor(Color.BLUE);
        g.fillRect(width / 2, 0, width - width / 2, height);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    private static Media media(String contentType, String objectName) {
        Media m = new Media();
        m.setId("m1");
        m.setContentType(contentType);
        m.setObjectName(objectName);
        return m;
    }

    // --- process ---

    @Test
    void process_givenNonImage_marksReadyWithoutVariants() {
        Media m = media("application/pdf", "media/u/plan.pdf");
        m.setProcessingError("old error");

        service.process(m, new byte[]{1, 2, 3});

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.READY);
        assertThat(m.getProcessingError()).isNull();
        assertThat(m.getProcessedAt()).isNotNull();
        assertThat(m.getVariants()).isEmpty();
        verify(storage, never()).uploadObject(anyString(), anyString(), any(), anyString());
        verify(mediaRepository).save(m);
    }

    @Test
    void process_givenNullContentType_treatsAsNonImage() {
        Media m = media(null, "media/u/blob");

        service.process(m, null);

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.READY);
        verify(mediaRepository).save(m);
    }

    @Test
    void process_givenLargeImage_generatesDownscaledVariantsOnly() throws IOException {
        Media m = media("image/png", "media/u/photo.png");

        service.process(m, png(1000, 500));

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.READY);
        assertThat(m.getWidth()).isEqualTo(1000);
        assertThat(m.getHeight()).isEqualTo(500);
        assertThat(m.getBlurHash()).isNotBlank();
        assertThat(m.getVariants()).extracting(MediaVariant::label)
                .containsExactly("thumb", "small", "medium");
        assertThat(m.getVariants()).extracting(MediaVariant::width).containsExactly(240, 480, 960);
        assertThat(m.getVariants()).extracting(MediaVariant::height).containsExactly(120, 240, 480);
        assertThat(m.getVariants()).allSatisfy(v -> {
            assertThat(v.contentType()).isEqualTo("image/jpeg");
            assertThat(v.sizeBytes()).isPositive();
        });
        verify(storage).uploadObject(eq("media/u/photo/thumb.jpg"), eq("image/jpeg"), any(), eq(CACHE));
        verify(storage).uploadObject(eq("media/u/photo/small.jpg"), eq("image/jpeg"), any(), eq(CACHE));
        verify(storage).uploadObject(eq("media/u/photo/medium.jpg"), eq("image/jpeg"), any(), eq(CACHE));
        verify(storage, never()).uploadObject(eq("media/u/photo/large.jpg"), anyString(), any(), anyString());
        verify(mediaRepository).save(m);
    }

    @Test
    void process_givenImageSmallerThanEveryVariant_isReadyWithNoVariants() throws IOException {
        Media m = media("image/png", "media/u/tiny.png");

        service.process(m, png(200, 100));

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.READY);
        assertThat(m.getVariants()).isEmpty();
        assertThat(m.getBlurHash()).isNotBlank();
        verify(storage, never()).uploadObject(anyString(), anyString(), any(), anyString());
    }

    @Test
    void process_givenWidthEqualToVariant_skipsThatVariant() throws IOException {
        Media m = media("image/png", "media/u/edge.png");

        service.process(m, png(240, 240));

        assertThat(m.getVariants()).isEmpty();
    }

    @Test
    void process_givenObjectNameWithoutExtensionAndDottedFolder_keepsFullPathAsBase() throws IOException {
        Media m = media("image/png", "media/u.v/photo");

        service.process(m, png(300, 300));

        verify(storage).uploadObject(eq("media/u.v/photo/thumb.jpg"), anyString(), any(), anyString());
    }

    @Test
    void process_givenUndecodableImage_marksFailedAndSaves() {
        Media m = media("image/heic", "media/u/photo.heic");

        service.process(m, new byte[]{0, 1, 2, 3});

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.FAILED);
        assertThat(m.getProcessingError()).contains("Unsupported image format").contains("image/heic");
        assertThat(m.getProcessedAt()).isNotNull();
        verify(mediaRepository).save(m);
    }

    @Test
    void process_givenUploadFailure_marksFailedWithMessage() throws IOException {
        Media m = media("image/png", "media/u/photo.png");
        doThrow(new IllegalStateException("GCS down"))
                .when(storage).uploadObject(anyString(), anyString(), any(), anyString());

        service.process(m, png(500, 500));

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.FAILED);
        assertThat(m.getProcessingError()).isEqualTo("GCS down");
        verify(mediaRepository).save(m);
    }

    @Test
    void process_givenNullBytesForImage_marksFailed() {
        Media m = media("image/png", "media/u/photo.png");

        service.process(m, null);

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.FAILED);
        verify(mediaRepository).save(m);
    }

    @Test
    void process_givenVeryLongErrorMessage_truncatesTo500Chars() throws IOException {
        Media m = media("image/png", "media/u/photo.png");
        doThrow(new IllegalStateException("x".repeat(800)))
                .when(storage).uploadObject(anyString(), anyString(), any(), anyString());

        service.process(m, png(500, 500));

        assertThat(m.getProcessingError()).hasSize(500);
    }

    // --- processAsync ---

    @Test
    void processAsync_givenUnknownMedia_doesNothing() {
        when(mediaRepository.findById("m1")).thenReturn(Optional.empty());

        service.processAsync("m1");

        verify(storage, never()).openReadStream(anyString());
        verify(mediaRepository, never()).save(any());
    }

    @Test
    void processAsync_givenNonImage_marksReadyWithoutDownloading() {
        Media m = media("application/pdf", "media/u/plan.pdf");
        when(mediaRepository.findById("m1")).thenReturn(Optional.of(m));

        service.processAsync("m1");

        verify(storage, never()).openReadStream(anyString());
        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.READY);
        verify(mediaRepository).save(m);
    }

    @Test
    void processAsync_givenMissingOriginal_marksFailed() {
        Media m = media("image/png", "media/u/photo.png");
        when(mediaRepository.findById("m1")).thenReturn(Optional.of(m));
        when(storage.openReadStream("media/u/photo.png")).thenReturn(failingStream(new byte[0]));

        service.processAsync("m1");

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.FAILED);
        assertThat(m.getProcessingError()).isEqualTo("Original could not be read from storage");
        verify(mediaRepository).save(m);
    }

    @Test
    void processAsync_givenStreamFailingAfterImageData_marksFailedWithoutVariants() throws IOException {
        Media m = media("image/png", "media/u/photo.png");
        when(mediaRepository.findById("m1")).thenReturn(Optional.of(m));
        when(storage.openReadStream("media/u/photo.png")).thenReturn(failingStream(png(300, 150)));

        service.processAsync("m1");

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.FAILED);
        assertThat(m.getProcessingError()).isEqualTo("Original could not be read from storage");
        verify(storage, never()).uploadObject(anyString(), anyString(), any(), anyString());
        verify(mediaRepository).save(m);
    }

    /** Serves {@code head}, then fails like a GCS read of a missing or broken object. */
    private static InputStream failingStream(byte[] head) {
        return new SequenceInputStream(new ByteArrayInputStream(head), new InputStream() {
            @Override
            public int read() throws IOException {
                throw new IOException("404 Not Found");
            }
        });
    }

    @Test
    void processAsync_givenStorageError_marksFailed() {
        Media m = media("image/png", "media/u/photo.png");
        when(mediaRepository.findById("m1")).thenReturn(Optional.of(m));
        when(storage.openReadStream("media/u/photo.png")).thenThrow(new IllegalStateException("GCS not configured"));

        service.processAsync("m1");

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.FAILED);
        assertThat(m.getProcessingError()).isEqualTo("Original could not be read from storage");
        verify(mediaRepository).save(m);
    }

    @Test
    void processAsync_givenImageOriginal_downloadsAndProcesses() throws IOException {
        Media m = media("image/png", "media/u/photo.png");
        when(mediaRepository.findById("m1")).thenReturn(Optional.of(m));
        when(storage.openReadStream("media/u/photo.png")).thenReturn(new ByteArrayInputStream(png(300, 150)));

        service.processAsync("m1");

        assertThat(m.getProcessingStatus()).isEqualTo(MediaProcessingStatus.READY);
        assertThat(m.getVariants()).extracting(MediaVariant::label).containsExactly("thumb");
        verify(mediaRepository).save(m);
    }
}
