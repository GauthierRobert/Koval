package com.koval.trainingplannerbackend.auth.threshold;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.time.LocalDate;

/**
 * One dated threshold value of an athlete: from {@link #effectiveFrom} on, until the next entry of
 * the same type, sessions are measured against {@link #value}. A {@code null} value means the
 * threshold was cleared.
 */
@Getter
@Setter
@NoArgsConstructor
@Document(collection = "threshold_history")
@CompoundIndexes({
        @CompoundIndex(name = "user_type_date", def = "{ 'userId': 1, 'type': 1, 'effectiveFrom': 1 }"),
        // Serves the per-user history read sorted by effectiveFrom then recordedAt.
        @CompoundIndex(name = "user_date_recorded", def = "{ 'userId': 1, 'effectiveFrom': 1, 'recordedAt': 1 }")
})
public class ThresholdHistoryEntry {

    @Id
    private String id;
    private String userId;
    private ThresholdType type;
    private Integer value;
    private LocalDate effectiveFrom;
    private Instant recordedAt;
    private ThresholdSource source;
    /** User who made the change (the athlete, or a coach recording a test result). */
    private String changedBy;

    public ThresholdHistoryEntry(String userId, ThresholdType type, Integer value, LocalDate effectiveFrom,
                                 ThresholdSource source, String changedBy) {
        this.userId = userId;
        this.type = type;
        this.value = value;
        this.effectiveFrom = effectiveFrom;
        this.recordedAt = Instant.now();
        this.source = source;
        this.changedBy = changedBy;
    }
}
