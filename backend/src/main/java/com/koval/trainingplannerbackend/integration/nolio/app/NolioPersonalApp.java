package com.koval.trainingplannerbackend.integration.nolio.app;

import com.koval.trainingplannerbackend.auth.TokenCipher;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * A user's own Nolio API v2 partner app ("bring your own app"), for athletes whose Nolio
 * plan gives them API access when Koval's shared app is not available to them. Its id is
 * the unguessable segment of the user's webhook URL
 * ({@code /api/integration/nolio/webhook/{id}}). The client and webhook secrets are
 * encrypted at rest by {@link TokenCipher}, like provider tokens on {@code User}.
 */
@Document("nolio_personal_apps")
public class NolioPersonalApp {

    @Id
    private String id;

    @Indexed(unique = true)
    private String userId;

    private String clientId;
    private String clientSecret;
    private String webhookSecret;
    private Instant createdAt;
    private Instant updatedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getClientId() { return clientId; }
    public void setClientId(String clientId) { this.clientId = clientId; }

    public String getClientSecret() { return TokenCipher.open(clientSecret); }
    public void setClientSecret(String value) { this.clientSecret = TokenCipher.seal(value); }

    public String getWebhookSecret() { return TokenCipher.open(webhookSecret); }
    public void setWebhookSecret(String value) { this.webhookSecret = TokenCipher.seal(value); }

    public boolean hasWebhookSecret() { return webhookSecret != null && !webhookSecret.isBlank(); }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
