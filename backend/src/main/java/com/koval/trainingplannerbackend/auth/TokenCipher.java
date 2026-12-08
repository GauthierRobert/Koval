package com.koval.trainingplannerbackend.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * Encrypts third-party OAuth tokens (Strava, Garmin, Polar, Suunto, COROS, Wahoo, Zwift, Nolio) before they are
 * stored in the user's {@link ConnectedAccount}s, so a leaked database or backup does not hand out live access
 * to users' provider accounts.
 *
 * <p>AES-256-GCM with a random 96-bit IV per value; stored as {@code enc:v1:<base64(iv||ciphertext)>}.
 * The key comes from {@code TOKEN_ENCRYPTION_KEY} (base64 of 32 random bytes, e.g.
 * {@code openssl rand -base64 32}). Rollout is safe in both directions:
 * <ul>
 *   <li>no key configured: values are stored as before (plaintext) and a warning is logged once;</li>
 *   <li>key configured: new writes are encrypted; existing plaintext values are still read as-is
 *       and get encrypted the next time they are saved (every token refresh does that).</li>
 * </ul>
 * Losing the key makes stored tokens unreadable: users would have to reconnect their providers.
 *
 * <p>Wired statically (not as a bean) because the Mongo mapper populates {@code ConnectedAccount}
 * fields directly; its token getters/setters call it.
 */
public final class TokenCipher {

    private static final Logger log = LoggerFactory.getLogger(TokenCipher.class);
    static final String PREFIX = "enc:v1:";
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final SecureRandom RANDOM = new SecureRandom();

    private static volatile TokenCipher instance;

    private final SecretKeySpec key;

    TokenCipher(byte[] rawKey) {
        if (rawKey != null && rawKey.length != 32) {
            throw new IllegalStateException("TOKEN_ENCRYPTION_KEY must be 32 bytes (base64-encoded)");
        }
        this.key = rawKey == null ? null : new SecretKeySpec(rawKey, "AES");
    }

    static TokenCipher get() {
        TokenCipher local = instance;
        if (local == null) {
            synchronized (TokenCipher.class) {
                local = instance;
                if (local == null) {
                    String configured = System.getProperty("token.encryption-key", System.getenv("TOKEN_ENCRYPTION_KEY"));
                    if (configured == null || configured.isBlank()) {
                        log.warn("TOKEN_ENCRYPTION_KEY is not set: third-party OAuth tokens are stored unencrypted");
                        local = new TokenCipher(null);
                    } else {
                        local = new TokenCipher(Base64.getDecoder().decode(configured.trim()));
                    }
                    instance = local;
                }
            }
        }
        return local;
    }

    public static String seal(String plaintext) {
        return get().encrypt(plaintext);
    }

    public static String open(String stored) {
        return get().decrypt(stored);
    }

    String encrypt(String plaintext) {
        if (plaintext == null || key == null || plaintext.startsWith(PREFIX)) return plaintext;
        try {
            byte[] iv = new byte[IV_BYTES];
            RANDOM.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            byte[] ct = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            byte[] out = new byte[iv.length + ct.length];
            System.arraycopy(iv, 0, out, 0, iv.length);
            System.arraycopy(ct, 0, out, iv.length, ct.length);
            return PREFIX + Base64.getEncoder().encodeToString(out);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Token encryption failed", e);
        }
    }

    String decrypt(String stored) {
        if (stored == null || !stored.startsWith(PREFIX)) return stored; // legacy plaintext
        if (key == null) {
            throw new IllegalStateException("Encrypted provider token found but TOKEN_ENCRYPTION_KEY is not set");
        }
        try {
            byte[] in = Base64.getDecoder().decode(stored.substring(PREFIX.length()));
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, in, 0, IV_BYTES));
            byte[] pt = cipher.doFinal(in, IV_BYTES, in.length - IV_BYTES);
            return new String(pt, StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException("Provider token could not be decrypted (wrong TOKEN_ENCRYPTION_KEY?)", e);
        }
    }
}
