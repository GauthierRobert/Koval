package com.koval.trainingplannerbackend.training;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.training.metrics.TrainingMetricsService;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingResponse;
import com.koval.trainingplannerbackend.training.received.ReceivedTrainingService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** REST API for training plan CRUD operations, discovery, and received training queries. */
@RestController
@RequestMapping("/api/trainings")
public class TrainingController {

    private final TrainingService trainingService;
    private final TrainingMetricsService metricsService;
    private final TrainingAccessService trainingAccessService;
    private final ReceivedTrainingService receivedTrainingService;

    public TrainingController(TrainingService trainingService,
                              TrainingMetricsService metricsService,
                              TrainingAccessService trainingAccessService,
                              ReceivedTrainingService receivedTrainingService) {
        this.trainingService = trainingService;
        this.metricsService = metricsService;
        this.trainingAccessService = trainingAccessService;
        this.receivedTrainingService = receivedTrainingService;
    }

    /** Creates a new training plan for the authenticated user. */
    @PostMapping
    public ResponseEntity<Training> createTraining(@Valid @RequestBody Training training) {
        String userId = SecurityUtils.getCurrentUserId();
        Training created = trainingService.createTraining(training, userId);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    /** Retrieves a training by ID, enriched with the requesting user's zone-based metrics. */
    @GetMapping("/{id}")
    public ResponseEntity<Training> getTraining(@PathVariable String id) {
        Training training = trainingService.getTrainingById(id);
        String userId = SecurityUtils.getCurrentUserId();
        trainingAccessService.verifyAccess(userId,training);
        metricsService.enrichTrainingForUser(training, userId);
        return ResponseEntity.ok(training);
    }

    /** Duplicates a training, returning a fresh copy owned by the current user. */
    @PostMapping("/{id}/duplicate")
    public ResponseEntity<Training> duplicateTraining(@PathVariable String id) {
        String userId = SecurityUtils.getCurrentUserId();
        Training source = trainingService.getTrainingById(id);
        trainingAccessService.verifyAccess(userId, source);
        Training copy = trainingService.duplicateTraining(source, userId);
        return ResponseEntity.status(HttpStatus.CREATED).body(copy);
    }

    /** Updates an existing training (partial update: only non-null fields are applied). */
    @PutMapping("/{id}")
    public ResponseEntity<Training> updateTraining(@PathVariable String id,
                                                   @RequestBody Training updates) {
        Training existing = trainingService.getTrainingById(id);
        String userId = SecurityUtils.getCurrentUserId();
        trainingAccessService.verifyWriteAccess(userId,existing);
        Training updated = trainingService.updateTraining(existing, updates, userId);
        return ResponseEntity.ok(updated);
    }

    /** Deletes a training by ID after verifying access. */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteTraining(@PathVariable String id) {
        Training existing = trainingService.getTrainingById(id);
        String userId = SecurityUtils.getCurrentUserId();
        trainingAccessService.verifyWriteAccess(userId,existing);
        trainingService.deleteTraining(existing);
        return ResponseEntity.noContent().build();
    }

    /** Lists all trainings created by the authenticated user, enriched with user-specific metrics. */
    @GetMapping
    public ResponseEntity<List<Training>> listTrainings() {
        String userId = SecurityUtils.getCurrentUserId();
        List<Training> trainings = trainingService.listTrainingsByUser(userId);
        metricsService.enrichTrainings(trainings, userId);
        return ResponseEntity.ok(trainings);
    }

    /** Lists trainings received by the authenticated athlete (from coach assignments and club sessions). */
    @GetMapping("/received")
    public ResponseEntity<List<ReceivedTrainingResponse>> getReceivedTrainings() {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(receivedTrainingService.getReceivedTrainings(userId));
    }

    /** Discovers trainings from clubs the user is an active member of. */
    @GetMapping("/club-trainings")
    public ResponseEntity<List<Training>> listClubTrainings() {
        String userId = SecurityUtils.getCurrentUserId();
        List<Training> trainings = trainingService.discoverClubTrainings(userId);
        metricsService.enrichTrainings(trainings, userId);
        return ResponseEntity.ok(trainings);
    }

    /** Paginated variant of {@link #listTrainings()}. */
    @GetMapping(params = "page")
    public ResponseEntity<Page<Training>> listTrainings(Pageable pageable) {
        String userId = SecurityUtils.getCurrentUserId();
        Page<Training> page = trainingService.listTrainingsByUser(userId, pageable);
        metricsService.enrichTrainings(page.getContent(), userId);
        return ResponseEntity.ok(page);
    }

    /**
     * Lightweight summary list: same filter as {@link #listTrainings()} but the
     * {@code blocks} array is stripped at the DB level — use this for cards and
     * pickers, and call {@link #getTraining(String)} to load the full document.
     */
    @GetMapping("/summary")
    public ResponseEntity<List<TrainingSummary>> listTrainingSummaries() {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(trainingService.listSummariesByUser(userId));
    }

    @GetMapping(value = "/summary", params = "page")
    public ResponseEntity<Page<TrainingSummary>> listTrainingSummaries(Pageable pageable) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(trainingService.listSummariesByUser(userId, pageable));
    }

    @GetMapping("/club-trainings/summary")
    public ResponseEntity<List<TrainingSummary>> listClubTrainingSummaries() {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(trainingService.discoverClubTrainingSummaries(userId));
    }

    /**
     * Toggle the favorite flag on a training. Returns the new {@code favorite} state.
     * {@code favorite} lives on the shared document, so write access is required (club members
     * or athletes who merely received the training cannot flip it for the owner).
     */
    @PostMapping("/{id}/favorite")
    public ResponseEntity<Training> toggleFavorite(@PathVariable String id) {
        String userId = SecurityUtils.getCurrentUserId();
        Training training = trainingAccessService.loadWritable(userId, id);
        return ResponseEntity.ok(trainingService.toggleFavorite(training));
    }

    /** Replace the tag set on a training (normalized server-side). */
    @PutMapping("/{id}/tags")
    public ResponseEntity<Training> setTags(@PathVariable String id,
                                            @RequestBody TagsRequest request) {
        Training existing = trainingService.getTrainingById(id);
        String userId = SecurityUtils.getCurrentUserId();
        trainingAccessService.verifyWriteAccess(userId, existing);
        return ResponseEntity.ok(trainingService.setTags(existing, request.tags()));
    }

    public record TagsRequest(List<String> tags) {}

}
