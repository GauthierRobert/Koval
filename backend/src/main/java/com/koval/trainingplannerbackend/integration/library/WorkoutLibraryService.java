package com.koval.trainingplannerbackend.integration.library;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * "Send to Garmin / Wahoo / Suunto" on a workout, without planning it: the workout goes to the
 * app's library with the caller's tokens. Any training the caller can read may be sent; sending it
 * again updates the copy sent before ({@link WorkoutLibraryExport}).
 */
@Service
public class WorkoutLibraryService {

    private final List<WorkoutLibraryProvider> providers;
    private final WorkoutLibraryExportRepository exportRepository;
    private final TrainingAccessService trainingAccessService;
    private final UserService userService;

    public WorkoutLibraryService(List<WorkoutLibraryProvider> providers,
                                 WorkoutLibraryExportRepository exportRepository,
                                 TrainingAccessService trainingAccessService,
                                 UserService userService) {
        this.providers = providers;
        this.exportRepository = exportRepository;
        this.trainingAccessService = trainingAccessService;
        this.userService = userService;
    }

    /** The caller's connected apps that take undated workouts, with when this one was last sent. */
    public List<WorkoutLibraryTargetResponse> targets(String userId, String trainingId) {
        Training training = trainingAccessService.loadReadable(userId, trainingId);
        User athlete = userService.getUserById(userId);
        Map<String, WorkoutLibraryExport> sent = exportRepository.findByAthleteIdAndTrainingId(userId, trainingId)
                .stream()
                .collect(Collectors.toMap(WorkoutLibraryExport::getProviderId, Function.identity(), (a, b) -> a));
        return providers.stream()
                .filter(provider -> provider.isConnected(athlete))
                .map(provider -> {
                    WorkoutLibraryExport export = sent.get(provider.providerId());
                    return new WorkoutLibraryTargetResponse(provider.providerId(), provider.supports(training),
                            export != null ? export.getSentAt() : null);
                })
                .toList();
    }

    /** Sends (or refreshes) the workout in the app's library now. */
    public WorkoutLibraryTargetResponse send(String userId, String trainingId, String providerId) {
        WorkoutLibraryProvider provider = providers.stream()
                .filter(p -> p.providerId().equals(providerId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Workout library provider", providerId));
        Training training = trainingAccessService.loadReadable(userId, trainingId);
        User athlete = userService.getUserById(userId);
        if (!provider.isConnected(athlete)) {
            throw new ValidationException("This account is not connected", "PROVIDER_NOT_CONNECTED");
        }
        if (!provider.supports(training)) {
            throw new ValidationException("This app does not accept this kind of workout", "PROVIDER_UNSUPPORTED");
        }
        WorkoutLibraryExport export = exportRepository
                .findByAthleteIdAndTrainingIdAndProviderId(userId, trainingId, providerId)
                .orElseGet(() -> new WorkoutLibraryExport(userId, trainingId, providerId));
        export.setExternalRef(provider.save(athlete, training, export.getExternalRef()));
        export.setSentAt(LocalDateTime.now());
        exportRepository.save(export);
        return new WorkoutLibraryTargetResponse(providerId, true, export.getSentAt());
    }
}
