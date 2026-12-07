package com.koval.trainingplannerbackend.integration.strava;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Streams parsed into primitive arrays must build the same FIT bytes as the boxed streams the
 * Strava client used to return. The expected digests were produced by {@link FitFileBuilder}
 * before it read primitive arrays, from {@link StravaStreamsFixture#legacyStreams}.
 */
class StravaStreamsTest {

    private static final LocalDateTime START = LocalDateTime.of(2026, 6, 1, 7, 0);

    @ParameterizedTest
    @CsvSource({
            "CYCLING, true,  9fae90669860520448a225c9c00133d9f2fd8f69f0260865ffd25f9fedf8c490",
            "CYCLING, false, a62ab63f270227c3afd8fb6bc53be22d23d202d3df6570b6216142a474150153",
            "RUNNING, true,  991040d870606f18ce8104d90e527a76b71a7dc750b7a1ad43e5ebe952abb422",
            "RUNNING, false, 8108ac701d04d1b3ce6bc955cd0f18c53e2452d9bb81fa12e49fd2aefe6141af"
    })
    void parsedStreams_buildTheSameFitAsTheBoxedStreams(String sport, boolean gps, String expectedSha256)
            throws Exception {
        String json = gps ? StravaStreamsFixture.JSON : StravaStreamsFixture.JSON_WITHOUT_GPS;

        byte[] fromArrays = build(parse(json), sport);
        byte[] fromLists = new FitFileBuilder().buildFromStreams(
                StravaStreamsFixture.legacyStreams(new ObjectMapper(), json), sport, START, 70, 40,
                200.5, 140.2, 85.7, 7.3, List.of());

        assertThat(sha256(fromArrays)).isEqualTo(expectedSha256);
        assertThat(fromLists).isEqualTo(fromArrays);
    }

    @Test
    void parse_keepsTheBoxedConversions() throws Exception {
        StravaStreams s = parse(StravaStreamsFixture.JSON);

        assertThat(s.watts()).containsExactly(200, 0, 215, 230, -5, 250, 260, 270, (int) 3000000000L, 280);
        assertThat(s.heartrate()[3]).isEqualTo(123);
        assertThat(s.cadence()).hasSize(9);
        assertThat(s.velocitySmooth()[2]).isZero();
        assertThat(s.lat()).hasSize(9);
        assertThat(s.lat()[0]).isEqualTo(50.8503);
        assertThat(s.lng()[6]).isEqualTo(-70.25);
        for (int missing : new int[]{2, 3, 5}) {
            assertThat(s.lat()[missing]).isNaN();
            assertThat(s.lng()[missing]).isNaN();
        }
        assertThat(s.lat()[4]).isEqualTo(200.0);
    }

    @Test
    void parse_nonObjectOrEmptyBody_hasNoStreams() throws Exception {
        for (String body : List.of("", "[]", "null", "{\"time\": 3, \"watts\": {\"data\": 5}}")) {
            assertThat(parse(body).time()).as(body).isNull();
        }
    }

    private static StravaStreams parse(String json) throws Exception {
        return StravaStreams.parse(new ByteArrayInputStream(json.getBytes(StandardCharsets.UTF_8)));
    }

    private static byte[] build(StravaStreams streams, String sport) {
        return new FitFileBuilder().buildFromStreams(streams, sport, START, 70, 40,
                200.5, 140.2, 85.7, 7.3, List.of());
    }

    private static String sha256(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }
}
