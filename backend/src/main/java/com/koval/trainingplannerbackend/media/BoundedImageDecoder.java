package com.koval.trainingplannerbackend.media;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.util.Iterator;

import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;

/**
 * Decodes an uploaded image without letting its declared size pick the heap it takes: a small
 * PNG can declare 20000x20000 pixels (1.6 GB as a bitmap, against a 256 MB heap). The size is
 * read from the header first; huge images are refused, large ones decoded subsampled, which
 * still leaves well over the widest variant (1920 px).
 */
final class BoundedImageDecoder {

    /** Above this the image is refused: even a subsampled decode walks every source pixel. */
    static final long MAX_SOURCE_PIXELS = 250_000_000L;
    /** Largest bitmap kept in memory (~64 MB as ARGB). */
    static final long MAX_DECODED_PIXELS = 16_000_000L;

    /** The decoded (possibly subsampled) image and the original's dimensions. */
    record Decoded(BufferedImage image, int width, int height) {}

    private BoundedImageDecoder() {
    }

    /**
     * @return the decoded image, or {@code null} when no reader handles the format
     * @throws IllegalArgumentException when the image declares more than {@link #MAX_SOURCE_PIXELS}
     */
    static Decoded decode(InputStream in) throws IOException {
        // Closing this stream leaves {@code in} open, so the caller can still drain it.
        try (ImageInputStream iis = ImageIO.createImageInputStream(in)) {
            if (iis == null) {
                return null;
            }
            Iterator<ImageReader> readers = ImageIO.getImageReaders(iis);
            if (!readers.hasNext()) {
                return null;
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(iis, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                ImageReadParam param = reader.getDefaultReadParam();
                int step = subsamplingStep(width, height);
                param.setSourceSubsampling(step, step, 0, 0);
                return new Decoded(reader.read(0, param), width, height);
            } finally {
                reader.dispose();
            }
        }
    }

    /** Smallest step keeping the decoded bitmap within {@link #MAX_DECODED_PIXELS}. */
    static int subsamplingStep(int width, int height) {
        long pixels = (long) width * height;
        if (width <= 0 || height <= 0 || pixels > MAX_SOURCE_PIXELS) {
            throw new IllegalArgumentException(
                    "Image too large: " + width + "x" + height + " pixels");
        }
        int step = 1;
        while (pixels / ((long) step * step) > MAX_DECODED_PIXELS) {
            step++;
        }
        return step;
    }
}
