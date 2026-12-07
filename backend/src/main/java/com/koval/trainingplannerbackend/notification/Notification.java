package com.koval.trainingplannerbackend.notification;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.Map;

/**
 * Persisted in-app notification. Written for every {@code sendToUser} dispatch
 * (after preference filtering) so users can see history independent of FCM
 * delivery.
 */
@Document(collection = "notifications")
@CompoundIndexes({
        @CompoundIndex(name = "userId_createdAt", def = "{'userId': 1, 'createdAt': -1}"),
        @CompoundIndex(name = "userId_read", def = "{'userId': 1, 'read': 1}"),
        // Nightly purge of old read notifications (CleanupScheduler: read = true, readAt < cutoff).
        @CompoundIndex(name = "read_readAt", def = "{'read': 1, 'readAt': 1}")
})
public class Notification {

    @Id
    private String id;

    private String userId;

    private String type;
    private String title;
    private String body;
    private Map<String, String> data;

    private Boolean read;

    private Instant readAt;

    private Instant createdAt;

    public Notification() {
        this.createdAt = Instant.now();
    }

    public Notification(String userId, String type, String title, String body, Map<String, String> data) {
        this.userId = userId;
        this.type = type;
        this.title = title;
        this.body = body;
        this.data = data;
        this.read = Boolean.FALSE;
        this.createdAt = Instant.now();
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getType() { return type; }
    public void setType(String type) { this.type = type; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getBody() { return body; }
    public void setBody(String body) { this.body = body; }

    public Map<String, String> getData() { return data; }
    public void setData(Map<String, String> data) { this.data = data; }

    public Boolean isRead() { return read; }
    public void setRead(boolean read) { this.read = read; }

    public Instant getReadAt() { return readAt; }
    public void setReadAt(Instant readAt) { this.readAt = readAt; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
