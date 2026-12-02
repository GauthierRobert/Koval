package com.koval.trainingplannerbackend.auth;

import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * Short-lived, single-use code handed to the mobile app through the {@code koval://} deep link
 * instead of the JWT itself. Only the SHA-256 hash of the code is stored.
 */
@Getter
@Setter
@Document(collection = "mobile_login_codes")
public class MobileLoginCode {
    @Id
    private String id;

    @Indexed(unique = true)
    private String codeHash;

    private String userId;

    @Indexed(expireAfter = "0s")
    private Instant expiresAt;
}
