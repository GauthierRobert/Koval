package com.koval.trainingplannerbackend.auth;

import org.junit.jupiter.api.Test;

import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TokenCipherTest {

    private static byte[] key(int fill) {
        byte[] k = new byte[32];
        Arrays.fill(k, (byte) fill);
        return k;
    }

    @Test
    void roundTrip_withKey_encryptsAndDecrypts() {
        TokenCipher cipher = new TokenCipher(key(7));
        String sealed = cipher.encrypt("strava-access-token");

        assertThat(sealed).startsWith(TokenCipher.PREFIX).doesNotContain("strava-access-token");
        assertThat(cipher.encrypt("strava-access-token")).isNotEqualTo(sealed); // random IV
        assertThat(cipher.decrypt(sealed)).isEqualTo("strava-access-token");
    }

    @Test
    void legacyPlaintext_isReadAsIs() {
        assertThat(new TokenCipher(key(7)).decrypt("old-plain-token")).isEqualTo("old-plain-token");
    }

    @Test
    void noKey_storesPlaintext() {
        assertThat(new TokenCipher(null).encrypt("t")).isEqualTo("t");
    }

    @Test
    void wrongKey_failsLoudly() {
        String sealed = new TokenCipher(key(7)).encrypt("t");
        assertThatThrownBy(() -> new TokenCipher(key(8)).decrypt(sealed)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void nullsPassThrough() {
        TokenCipher cipher = new TokenCipher(key(7));
        assertThat(cipher.encrypt(null)).isNull();
        assertThat(cipher.decrypt(null)).isNull();
    }
}
