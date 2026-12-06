package com.koval.trainingplannerbackend.wellness;

import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.time.LocalDate;

/**
 * One athlete's morning wellness log for a calendar day: HRV, resting heart rate, sleep and
 * subjective 1-5 scores. At most one entry per athlete per day (unique {@code userId + date}).
 */
@Getter
@Setter
@Document(collection = "wellness_entries")
@CompoundIndex(name = "user_date_unique", def = "{'userId': 1, 'date': 1}", unique = true)
public class WellnessEntry {

    @Id
    private String id;

    private String userId;
    private LocalDate date;

    /** Heart-rate variability, RMSSD in milliseconds. */
    private Double hrvRmssd;
    /** Morning resting heart rate in bpm. */
    private Integer restingHr;
    private Double sleepHours;

    /** Subjective scores from 1 to 5 (fatigue, soreness and stress: 5 = highest). */
    private Integer sleepQuality;
    private Integer fatigue;
    private Integer soreness;
    private Integer stress;
    private Integer mood;

    private String notes;

    private Instant createdAt;
    private Instant updatedAt;
}
