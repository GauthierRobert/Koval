package com.koval.trainingplannerbackend.integration.library;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface WorkoutLibraryExportRepository extends MongoRepository<WorkoutLibraryExport, String> {

    List<WorkoutLibraryExport> findByAthleteIdAndTrainingId(String athleteId, String trainingId);

    Optional<WorkoutLibraryExport> findByAthleteIdAndTrainingIdAndProviderId(String athleteId, String trainingId,
                                                                            String providerId);
}
