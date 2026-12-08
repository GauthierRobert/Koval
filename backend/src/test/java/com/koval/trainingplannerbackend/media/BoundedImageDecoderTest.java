package com.koval.trainingplannerbackend.media;

import org.junit.jupiter.api.Test;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

import javax.imageio.ImageIO;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BoundedImageDecoderTest {

    @Test
    void smallImage_isDecodedAtFullSize() throws IOException {
        BoundedImageDecoder.Decoded decoded = BoundedImageDecoder.decode(
                new ByteArrayInputStream(png(300, 200)));

        assertThat(decoded.width()).isEqualTo(300);
        assertThat(decoded.height()).isEqualTo(200);
        assertThat(decoded.image().getWidth()).isEqualTo(300);
        assertThat(decoded.image().getHeight()).isEqualTo(200);
    }

    @Test
    void unknownFormat_returnsNull() throws IOException {
        byte[] notAnImage = "not an image".getBytes(StandardCharsets.UTF_8);

        assertThat(BoundedImageDecoder.decode(new ByteArrayInputStream(notAnImage))).isNull();
    }

    @Test
    void subsamplingStep_keepsDecodedBitmapWithinLimit() {
        assertThat(BoundedImageDecoder.subsamplingStep(4000, 3000)).isEqualTo(1);   // 12 MP
        assertThat(BoundedImageDecoder.subsamplingStep(8000, 6000)).isEqualTo(2);   // 48 MP -> 12 MP
        int step = BoundedImageDecoder.subsamplingStep(16320, 12240);               // 200 MP
        long decoded = (16320L / step) * (12240L / step);
        assertThat(decoded).isLessThanOrEqualTo(BoundedImageDecoder.MAX_DECODED_PIXELS);
        // Still wider than the largest variant (1920 px).
        assertThat(16320 / step).isGreaterThan(1920);
    }

    @Test
    void declaredSizeAboveLimit_isRefusedBeforeDecoding() {
        assertThatThrownBy(() -> BoundedImageDecoder.subsamplingStep(20000, 20000))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("too large");
    }

    private static byte[] png(int width, int height) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", out);
        return out.toByteArray();
    }
}
