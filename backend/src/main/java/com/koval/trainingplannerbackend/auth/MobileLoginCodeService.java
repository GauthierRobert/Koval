package com.koval.trainingplannerbackend.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;

/**
 * Issues and redeems single-use mobile login codes, so the JWT never travels in the
 * {@code koval://auth/callback} deep link (where it could end up in OS or app logs).
 */
@Service
public class MobileLoginCodeService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final MongoTemplate mongoTemplate;
    private final long ttlSeconds;

    public MobileLoginCodeService(MongoTemplate mongoTemplate,
                                  @Value("${auth.mobile.code-ttl-seconds:120}") long ttlSeconds) {
        this.mongoTemplate = mongoTemplate;
        this.ttlSeconds = ttlSeconds;
    }

    /** Creates a code for {@code userId} and returns the raw value (only its hash is stored). */
    public String issue(String userId) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String code = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);

        MobileLoginCode entry = new MobileLoginCode();
        entry.setCodeHash(sha256(code));
        entry.setUserId(userId);
        entry.setExpiresAt(Instant.now().plusSeconds(ttlSeconds));
        mongoTemplate.insert(entry);
        return code;
    }

    /**
     * Atomically consumes a code: returns its user id once, then the code is gone. Unknown,
     * already-used or expired codes yield empty.
     */
    public Optional<String> redeem(String code) {
        if (code == null || code.isBlank()) {
            return Optional.empty();
        }
        Query query = new Query(Criteria.where("codeHash").is(sha256(code))
                .and("expiresAt").gt(Instant.now()));
        return Optional.ofNullable(mongoTemplate.findAndRemove(query, MobileLoginCode.class))
                .map(MobileLoginCode::getUserId);
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
