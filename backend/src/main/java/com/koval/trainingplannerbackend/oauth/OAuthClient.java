package com.koval.trainingplannerbackend.oauth;

import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;

@Getter
@Setter
@Document(collection = "oauth_clients")
public class OAuthClient {
    @Id
    private String id;

    @Indexed(unique = true)
    private String clientId;

    private String clientSecretHash;
    private String clientName;
    private List<String> redirectUris;

    @Indexed
    private String userId;

    /**
     * Set when this record is a user's grant to a client identified by a Client ID Metadata
     * Document: the document URL (the client's public client_id). {@link #clientId} is then an
     * internal grant id, carried by the tokens so deleting the record revokes them.
     */
    private String metadataUrl;

    private Instant createdAt;
    private Instant lastUsedAt;
}
