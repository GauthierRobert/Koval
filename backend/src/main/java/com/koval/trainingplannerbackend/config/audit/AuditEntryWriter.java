package com.koval.trainingplannerbackend.config.audit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

/**
 * Persists audit entries off the request thread. A separate bean from {@link AuditLogAspect}
 * because {@code @Async} only applies to calls that go through the Spring proxy — a
 * self-invoked method on the aspect would run inline.
 */
@Component
public class AuditEntryWriter {

    private static final Logger audit = LoggerFactory.getLogger("AUDIT");

    private final AuditEntryRepository auditEntryRepository;

    public AuditEntryWriter(AuditEntryRepository auditEntryRepository) {
        this.auditEntryRepository = auditEntryRepository;
    }

    @Async
    public void write(AuditEntry entry) {
        try {
            auditEntryRepository.save(entry);
        } catch (RuntimeException e) {
            audit.warn("Failed to persist audit entry for action={}: {}", entry.getAction(), e.getMessage());
        }
    }
}
