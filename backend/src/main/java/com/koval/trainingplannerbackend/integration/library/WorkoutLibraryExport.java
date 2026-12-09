package com.koval.trainingplannerbackend.integration.library;

import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

/**
 * One training an athlete sent to one app's workout library. Kept so sending it again updates
 * that copy instead of adding another one.
 */
@Getter
@Setter
@Document(collection = "workout_library_exports")
@CompoundIndex(name = "athlete_training_provider_idx",
        def = "{'athleteId': 1, 'trainingId': 1, 'providerId': 1}", unique = true)
public class WorkoutLibraryExport {

    @Id
    private String id;
    private String athleteId;
    private String trainingId;
    private String providerId;
    private String externalRef;
    private LocalDateTime sentAt;

    public WorkoutLibraryExport() {}

    public WorkoutLibraryExport(String athleteId, String trainingId, String providerId) {
        this.athleteId = athleteId;
        this.trainingId = trainingId;
        this.providerId = providerId;
    }
}
