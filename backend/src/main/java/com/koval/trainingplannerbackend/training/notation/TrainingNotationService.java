package com.koval.trainingplannerbackend.training.notation;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.training.TrainingService;
import com.koval.trainingplannerbackend.training.WorkoutBlockStandardizer;
import com.koval.trainingplannerbackend.training.metrics.TrainingMetricsService;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.notation.dto.BatchImportResponse;
import com.koval.trainingplannerbackend.training.notation.dto.BatchPreviewResponse;
import com.koval.trainingplannerbackend.training.notation.dto.ImportedTraining;
import com.koval.trainingplannerbackend.training.notation.dto.NotationParseResponse;
import com.koval.trainingplannerbackend.training.notation.dto.WorkoutPreview;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Turns workout notation into trainings: parse one workout (live preview in the builder), preview a
 * batch, and import a batch all-or-nothing. Absolute targets are converted with the caller's thresholds.
 */
@Service
public class TrainingNotationService {

    private static final Logger log = LoggerFactory.getLogger(TrainingNotationService.class);

    private final TrainingService trainingService;
    private final TrainingMetricsService metricsService;
    private final WorkoutBlockStandardizer blockStandardizer;
    private final UserService userService;

    public TrainingNotationService(TrainingService trainingService, TrainingMetricsService metricsService,
                                   WorkoutBlockStandardizer blockStandardizer, UserService userService) {
        this.trainingService = trainingService;
        this.metricsService = metricsService;
        this.blockStandardizer = blockStandardizer;
        this.userService = userService;
    }

    public NotationThresholds thresholdsFor(String userId) {
        return userService.findById(userId).map(NotationThresholds::from).orElse(NotationThresholds.NONE);
    }

    /** Parses one workout. An invalid notation comes back as {@link NotationParseResponse#error()}. */
    public NotationParseResponse parse(String notation, String sportType, String userId) {
        SportType sport = SportType.fromString(sportType);
        try {
            var blocks = WorkoutNotationParser.parse(notation, thresholdsFor(userId), sport);
            WorkoutDraft draft = new WorkoutDraft(0, sport, null, null, null, notation, blocks);
            return NotationParseResponse.of(estimate(draft, userId));
        } catch (WorkoutNotationException e) {
            return NotationParseResponse.failure(e.getMessage(), e.position());
        }
    }

    /** The training a draft would become, with zones resolved and load estimated, without saving it. */
    public Training estimate(WorkoutDraft draft, String userId) {
        Training t = draft.toTraining();
        t.setCreatedBy(userId);
        t.setBlocks(blockStandardizer.standardize(t.getBlocks(), blockStandardizer.resolveZoneSystem(t, userId)));
        metricsService.calculateTrainingMetrics(t, userId);
        return t;
    }

    public BatchPreviewResponse previewBatch(String text, String userId) {
        BatchNotationParser.Result result = BatchNotationParser.parse(text, thresholdsFor(userId));
        List<WorkoutPreview> previews = result.drafts().stream()
                .map(d -> WorkoutPreview.of(d, null, estimate(d, userId)))
                .toList();
        return new BatchPreviewResponse(previews, result.errors(), result.valid());
    }

    /** Creates every workout of the batch, or none when any line is invalid. */
    public BatchImportResponse importBatch(String text, List<String> groupIds, String userId) {
        BatchNotationParser.Result result = BatchNotationParser.parse(text, thresholdsFor(userId));
        if (!result.valid()) throw invalid(result.errors());
        List<Training> created = createAll(result.drafts(), groupIds, userId);
        return new BatchImportResponse(created.stream().map(ImportedTraining::from).toList());
    }

    /**
     * Saves the drafts in order. If one save fails the ones already saved are deleted, so the
     * import leaves nothing half-done behind.
     */
    public List<Training> createAll(List<WorkoutDraft> drafts, List<String> groupIds, String userId) {
        List<Training> created = new ArrayList<>();
        try {
            for (WorkoutDraft draft : drafts) {
                Training t = draft.toTraining();
                if (groupIds != null) t.setGroupIds(new ArrayList<>(groupIds));
                created.add(trainingService.createTraining(t, userId));
            }
            return created;
        } catch (RuntimeException e) {
            deleteQuietly(created);
            throw e;
        }
    }

    public void deleteQuietly(List<Training> trainings) {
        for (Training t : trainings) {
            try {
                trainingService.deleteTraining(t.getId());
            } catch (RuntimeException cleanup) {
                log.warn("Could not roll back imported training {}", t.getId(), cleanup);
            }
        }
    }

    /** A 400 listing every line error. */
    public static ValidationException invalid(List<NotationLineError> errors) {
        String message = errors.stream()
                .map(e -> e.line() > 0 ? "Line " + e.line() + ": " + e.message() : e.message())
                .collect(Collectors.joining("; "));
        return new ValidationException(message, "NOTATION_INVALID");
    }
}
