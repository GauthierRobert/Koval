package com.koval.trainingplannerbackend.training;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioPushService;
import com.koval.trainingplannerbackend.integration.zwift.ZwiftWorkoutService;
import com.koval.trainingplannerbackend.training.metrics.TrainingMetricsService;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.zone.ZoneSystem;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.stream.Collectors;
import java.util.Set;
import java.util.Map;
import java.util.HashMap;
import java.util.Collection;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;

import static java.util.Optional.ofNullable;

/**
 * Service for Training CRUD operations.
 *
 * <p>Block-type normalization and zone resolution are delegated to
 * {@link WorkoutBlockStandardizer}.
 */
@Service
public class TrainingService {

    private final TrainingRepository trainingRepository;
    private final TrainingMetricsService metricsService;
    private final ClubMembershipRepository membershipRepository;
    private final ZwiftWorkoutService zwiftWorkoutService;
    private final NolioPushService nolioPushService;
    private final UserService userService;
    private final ObjectMapper objectMapper;
    private final WorkoutBlockStandardizer blockStandardizer;

    public TrainingService(TrainingRepository trainingRepository,
                           TrainingMetricsService metricsService,
                           ClubMembershipRepository membershipRepository,
                           ZwiftWorkoutService zwiftWorkoutService,
                           NolioPushService nolioPushService,
                           UserService userService,
                           ObjectMapper objectMapper,
                           WorkoutBlockStandardizer blockStandardizer) {
        this.trainingRepository = trainingRepository;
        this.metricsService = metricsService;
        this.membershipRepository = membershipRepository;
        this.zwiftWorkoutService = zwiftWorkoutService;
        this.nolioPushService = nolioPushService;
        this.userService = userService;
        this.objectMapper = objectMapper;
        this.blockStandardizer = blockStandardizer;
    }

    /**
     * Duplicate an existing training. The copy is owned by {@code userId}, has a fresh
     * id, a "(copy)" suffix on the title, and is detached from any club assignments.
     */
    public Training duplicateTraining(String trainingId, String userId) {
        Training source = getTrainingById(trainingId);
        Training copy;
        try {
            // JSON round-trip handles polymorphism (CyclingTraining, RunningTraining, etc.)
            String json = objectMapper.writeValueAsString(source);
            copy = objectMapper.readValue(json, Training.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to clone training: " + e.getMessage(), e);
        }
        copy.setId(null);
        copy.setCreatedBy(userId);
        copy.setCreatedAt(LocalDateTime.now());
        copy.setTitle(source.getTitle() + " (copy)");
        copy.setClubIds(new ArrayList<>());
        copy.setClubGroupIds(new ArrayList<>());
        copy.setGroupIds(new ArrayList<>());
        return trainingRepository.save(copy);
    }

    /**
     * Create a new training workout.
     */
    public Training createTraining(Training training, String userId) {
        // Never honour a client-supplied id on create: save() would overwrite that document.
        training.setId(null);
        training.setCreatedBy(userId);
        training.setCreatedAt(LocalDateTime.now());
        metricsService.calculateTrainingMetrics(training, userId);
        ZoneSystem zoneSystem = blockStandardizer.resolveZoneSystem(training, userId);
        training.setBlocks(blockStandardizer.standardize(training.getBlocks(), zoneSystem));
        Training saved = trainingRepository.save(training);
        zwiftWorkoutService.autoSyncIfEnabled(userId, saved);
        nolioPushService.autoSyncIfEnabled(userId, saved);
        return saved;
    }

    /**
     * Update an existing training.
     */
    public Training updateTraining(String trainingId, Training updates) {
        Training training = trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));

        applyPartialUpdates(training, updates);

        metricsService.calculateTrainingMetrics(training, training.getCreatedBy());
        Training saved = trainingRepository.save(training);
        nolioPushService.autoSyncIfEnabled(saved.getCreatedBy(), saved);
        return saved;
    }

    private void applyPartialUpdates(Training training, Training updates) {
        ofNullable(updates.getTitle()).ifPresent(training::setTitle);
        ofNullable(updates.getDescription()).ifPresent(training::setDescription);
        ofNullable(updates.getSportType()).ifPresent(training::setSportType);
        // Apply zoneSystemId before block standardization so the latter can resolve zones.
        ofNullable(updates.getZoneSystemId()).ifPresent(training::setZoneSystemId);
        ofNullable(updates.getBlocks()).ifPresent(blocks -> {
            ZoneSystem zoneSystem = blockStandardizer.resolveZoneSystem(training, training.getCreatedBy());
            training.setBlocks(blockStandardizer.standardize(blocks, zoneSystem));
        });
        ofNullable(updates.getGroupIds()).ifPresent(training::setGroupIds);
        ofNullable(updates.getTrainingType()).ifPresent(training::setTrainingType);
        ofNullable(updates.getClubIds()).ifPresent(training::setClubIds);
        ofNullable(updates.getClubGroupIds()).ifPresent(training::setClubGroupIds);
        ofNullable(updates.getTags()).ifPresent(tags -> training.setTags(normalizeTags(tags)));
        ofNullable(updates.getFavorite()).ifPresent(training::setFavorite);
    }

    /**
     * Normalize user tags: trim, lowercase, drop blanks, dedupe (case-insensitive),
     * cap length and count to keep documents bounded.
     */
    private List<String> normalizeTags(List<String> raw) {
        if (raw == null) return new ArrayList<>();
        LinkedHashSet<String> seen = new LinkedHashSet<>();
        for (String tag : raw) {
            if (tag == null) continue;
            String trimmed = tag.trim().toLowerCase(Locale.ROOT);
            if (trimmed.isEmpty() || trimmed.length() > 32) continue;
            seen.add(trimmed);
            if (seen.size() >= 16) break;
        }
        return new ArrayList<>(seen);
    }

    /**
     * Toggle the favorite flag on a training. Atomic and idempotent — returns the
     * new state so the client doesn't need to refetch.
     */
    public Training toggleFavorite(String trainingId) {
        Training training = trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));
        training.setFavorite(!Boolean.TRUE.equals(training.getFavorite()));
        return trainingRepository.save(training);
    }

    /**
     * Replace the tag set on a training (normalized). Useful for the inline tag
     * editor on the detail page — sends one PUT instead of fiddling with PATCH.
     */
    public Training setTags(String trainingId, List<String> tags) {
        Training training = trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));
        training.setTags(normalizeTags(tags));
        return trainingRepository.save(training);
    }

    /**
     * Delete a training.
     */
    public void deleteTraining(String trainingId) {
        Training training = trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));

        String nolioWorkoutId = training.getNolioWorkoutId();
        String ownerId = training.getCreatedBy();

        trainingRepository.deleteById(trainingId);

        if (nolioWorkoutId != null && ownerId != null) {
            userService.findById(ownerId).ifPresent(owner ->
                    nolioPushService.deleteRemote(owner, nolioWorkoutId));
        }
    }

    /**
     * Get a training by ID.
     */
    public Training getTrainingById(String trainingId) {
        return trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));
    }

    /**
     * List trainings created by a user.
     */
    public List<Training> listTrainingsByUser(String userId) {
        return trainingRepository.findByCreatedBy(userId);
    }

    /**
     * Trainings created by a user without their {@code blocks} (empty list) — for filtering and
     * summarising a whole library without loading every workout structure. Never save these back.
     */
    public List<Training> listTrainingHeadersByUser(String userId) {
        return trainingRepository.findSummariesByCreatedBy(userId);
    }

    /** Titles keyed by training id, resolved in one block-free query. Unknown ids are absent. */
    public Map<String, String> titlesById(Collection<String> trainingIds) {
        Set<String> ids = trainingIds.stream()
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        if (ids.isEmpty()) return Map.of();
        Map<String, String> titles = new HashMap<>(ids.size());
        for (Training t : trainingRepository.findSummariesByIdIn(ids)) {
            titles.put(t.getId(), t.getTitle());
        }
        return titles;
    }

    /**
     * List trainings created by a user with pagination.
     */
    public Page<Training> listTrainingsByUser(String userId, Pageable pageable) {
        return trainingRepository.findByCreatedBy(userId, pageable);
    }

    /**
     * Lightweight summaries for list endpoints — excludes {@code blocks} at the
     * Mongo driver level so payloads are a few hundred bytes per item instead of
     * 50-100KB.
     */
    public List<TrainingSummary> listSummariesByUser(String userId) {
        return trainingRepository.findSummariesByCreatedBy(userId).stream()
                .map(TrainingSummary::from)
                .toList();
    }

    public Page<TrainingSummary> listSummariesByUser(String userId, Pageable pageable) {
        return trainingRepository.findSummariesByCreatedBy(userId, pageable)
                .map(TrainingSummary::from);
    }

    public List<TrainingSummary> discoverClubTrainingSummaries(String userId) {
        List<String> clubIds = activeClubIds(userId);
        if (clubIds.isEmpty()) return List.of();
        return trainingRepository.findSummariesByClubIdsIn(clubIds).stream()
                .map(TrainingSummary::from)
                .toList();
    }

    /**
     * Discover trainings from clubs the user is an active member of.
     */
    public List<Training> discoverClubTrainings(String userId) {
        List<String> clubIds = activeClubIds(userId);
        if (clubIds.isEmpty()) return List.of();
        return trainingRepository.findByClubIdsIn(clubIds);
    }

    private List<String> activeClubIds(String userId) {
        List<ClubMembership> memberships = membershipRepository.findByUserId(userId);
        return memberships.stream()
                .filter(m -> m.getStatus() == ClubMemberStatus.ACTIVE)
                .map(ClubMembership::getClubId)
                .toList();
    }

    /**
     * Add a club ID to a training's clubIds list (idempotent).
     */
    public Training addClubIdToTraining(String trainingId, String clubId) {
        Training training = getTrainingById(trainingId);
        training.addClubId(clubId);
        return trainingRepository.save(training);
    }

}
