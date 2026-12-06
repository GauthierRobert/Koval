package com.koval.trainingplannerbackend.goal;

import jakarta.validation.constraints.NotBlank;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Getter
@Setter
@Document(collection = "race_goals")
public class RaceGoal {

    @Id
    private String id;

    @Indexed
    private String athleteId;

    @NotBlank
    private String title;
    private String sport;        // CYCLING | RUNNING | SWIMMING | TRIATHLON | OTHER

    @Indexed
    private String priority;     // A | B | C
    private String distance;
    private String location;
    private String notes;
    private String targetTime;
    /** Own date of a goal without a linked race; a linked race's scheduledDate takes precedence. */
    private LocalDate targetDate;
    private LocalDateTime createdAt;

    @Indexed
    private String raceId;       // optional reference to Race catalog entry
}
