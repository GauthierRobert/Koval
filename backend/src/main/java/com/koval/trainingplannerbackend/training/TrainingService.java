package com.koval.trainingplannerbackend.training;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.group.ClubGroup;
import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.training.group.Group;
import com.koval.trainingplannerbackend.training.group.GroupRepository;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioPushService;
import com.koval.trainingplannerbackend.integration.sync.events.TrainingContentChangedEvent;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioSyncStatus;
import com.koval.trainingplannerbackend.integration.zwift.ZwiftWorkoutService;
import com.koval.trainingplannerbackend.training.metrics.TrainingMetricsService;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.zone.ZoneSystem;
import com.koval.trainingplannerbackend.training.zone.ZoneSystemService;
import org.springframework.context.ApplicationEventPublisher;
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
    private final ApplicationEventPublisher eventPublisher;
    private final UserService userService;
    private final ObjectMapper objectMapper;
    private final WorkoutBlockStandardizer blockStandardizer;
    private final GroupRepository groupRepository;
    private final ClubGroupRepository clubGroupRepository;
    private final ZoneSystemService zoneSystemService;

    public TrainingService(TrainingRepository trainingRepository,
                           TrainingMetricsService metricsService,
                           ClubMembershipRepository membershipRepository,
                           ZwiftWorkoutService zwiftWorkoutService,
                           NolioPushService nolioPushService,
                           UserService userService,
                           ObjectMapper objectMapper,
                           WorkoutBlockStandardizer blockStandardizer,
                           GroupRepository groupRepository,
                           ClubGroupRepository clubGroupRepository,
                           ZoneSystemService zoneSystemService,
                           ApplicationEventPublisher eventPublisher) {
        this.trainingRepository = trainingRepository;
        this.metricsService = metricsService;
        this.membershipRepository = membershipRepository;
        this.zwiftWorkoutService = zwiftWorkoutService;
        this.nolioPushService = nolioPushService;
        this.userService = userService;
        this.objectMapper = objectMapper;
        this.blockStandardizer = blockStandardizer;
        this.groupRepository = groupRepository;
        this.clubGroupRepository = clubGroupRepository;
        this.zoneSystemService = zoneSystemService;
        this.eventPublisher = eventPublisher;
    }

    /**
     * Duplicate an existing training. The copy is owned by {@code userId}, has a fresh
     * id, a "(copy)" suffix on the title, and is detached from any club assignments.
     */
    public Training duplicateTraining(String trainingId, String userId) {
        return duplicateTraining(getTrainingById(trainingId), userId);
    }

    /** {@link #duplicateTraining(String, String)} for a training the caller already loaded. */
    public Training duplicateTraining(Training source, String userId) {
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
        resetNolioState(copy);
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
        training.setZoneSystemId(zoneSystemService.checkAttachableZoneSystemId(training.getZoneSystemId(), userId));
        resetNolioState(training);
        training.setClubIds(ofNullable(training.getClubIds()).orElseGet(ArrayList::new));
        training.setClubGroupIds(ofNullable(training.getClubGroupIds()).orElseGet(ArrayList::new));
        training.setGroupIds(ofNullable(training.getGroupIds()).orElseGet(ArrayList::new));
        validateSharingTargets(null, training.getClubIds(), training.getClubGroupIds(),
                training.getGroupIds(), userId);
        metricsService.calculateTrainingMetrics(training, userId);
        ZoneSystem zoneSystem = blockStandardizer.resolveZoneSystem(training, userId);
        training.setBlocks(blockStandardizer.standardize(training.getBlocks(), zoneSystem));
        Training saved = trainingRepository.save(training);
        zwiftWorkoutService.autoSyncIfEnabled(userId, saved);
        return saved;
    }

    /**
     * Update an existing training on behalf of its owner (sharing targets are validated against
     * the owner). Prefer {@link #updateTraining(String, Training, String)} when the caller is known.
     */
    public Training updateTraining(String trainingId, Training updates) {
        return updateTraining(trainingId, updates, null);
    }

    /**
     * Update an existing training. Newly added {@code clubIds}/{@code clubGroupIds}/{@code groupIds}
     * are validated against {@code callerId} (falls back to the owner when null). The caller must
     * already hold write access to the training.
     */
    public Training updateTraining(String trainingId, Training updates, String callerId) {
        Training training = trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));
        return updateTraining(training, updates, callerId);
    }

    /**
     * {@link #updateTraining(String, Training, String)} for a training the caller already loaded
     * (e.g. for its write-access check); {@code training} is modified and saved.
     */
    public Training updateTraining(Training training, Training updates, String callerId) {
        String actorId = callerId != null ? callerId : training.getCreatedBy();
        validateSharingTargets(training,
                ofNullable(updates.getClubIds()).orElse(training.getClubIds()),
                ofNullable(updates.getClubGroupIds()).orElse(training.getClubGroupIds()),
                ofNullable(updates.getGroupIds()).orElse(training.getGroupIds()),
                actorId);
        if (updates.getZoneSystemId() != null
                && !updates.getZoneSystemId().equals(training.getZoneSystemId())) {
            // Never store a null here: applyPartialUpdates treats null as "unchanged".
            String checked = zoneSystemService.checkAttachableZoneSystemId(updates.getZoneSystemId(), actorId);
            updates.setZoneSystemId(checked != null ? checked : "");
        }
        applyPartialUpdates(training, updates);

        metricsService.calculateTrainingMetrics(training, training.getCreatedBy());
        Training saved = trainingRepository.save(training);
        // Copies already pushed to athletes' calendars (Garmin, Suunto, Nolio) are refreshed.
        eventPublisher.publishEvent(new TrainingContentChangedEvent(saved.getId()));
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
     * Sharing targets come from the client and widen who can read the training, so every id that is
     * not already on the stored document must be one the caller may publish to:
     * <ul>
     *   <li>{@code clubIds}: clubs where the caller is an ACTIVE member;</li>
     *   <li>{@code groupIds}: personal coach groups the caller owns;</li>
     *   <li>{@code clubGroupIds}: groups belonging to one of the resulting {@code clubIds} in which
     *       the caller is an ACTIVE member.</li>
     * </ul>
     * Ids already present are kept as-is so unrelated edits never fail on legacy data.
     *
     * @throws ForbiddenOperationException on the first id the caller may not use
     */
    private void validateSharingTargets(Training existing, List<String> clubIds, List<String> clubGroupIds,
                                        List<String> groupIds, String userId) {
        List<String> currentClubIds = existing != null ? ofNullable(existing.getClubIds()).orElse(List.of()) : List.of();
        List<String> currentClubGroupIds = existing != null ? ofNullable(existing.getClubGroupIds()).orElse(List.of()) : List.of();
        List<String> currentGroupIds = existing != null ? ofNullable(existing.getGroupIds()).orElse(List.of()) : List.of();

        List<String> addedClubIds = newIds(clubIds, currentClubIds);
        if (!addedClubIds.isEmpty()) {
            // One query for every added club; the first one (in request order) without an ACTIVE
            // membership is reported, as before.
            Set<String> activeClubIds = userId == null ? Set.of()
                    : membershipRepository.findByUserIdAndClubIdInAndStatus(userId, addedClubIds,
                            ClubMemberStatus.ACTIVE).stream()
                    .map(ClubMembership::getClubId)
                    .collect(Collectors.toSet());
            for (String clubId : addedClubIds) {
                if (!activeClubIds.contains(clubId)) {
                    throw new ForbiddenOperationException("You are not an active member of club " + clubId);
                }
            }
        }

        List<String> addedGroupIds = newIds(groupIds, currentGroupIds);
        if (!addedGroupIds.isEmpty()) {
            Map<String, Group> groups = groupRepository.findByIdIn(addedGroupIds).stream()
                    .collect(Collectors.toMap(Group::getId, g -> g, (a, b) -> a));
            for (String groupId : addedGroupIds) {
                Group group = groups.get(groupId);
                if (group == null || !userId.equals(group.getCoachId())) {
                    throw new ForbiddenOperationException("You do not own group " + groupId);
                }
            }
        }

        List<String> addedClubGroupIds = newIds(clubGroupIds, currentClubGroupIds);
        if (!addedClubGroupIds.isEmpty()) {
            Set<String> allowedClubIds = Set.copyOf(ofNullable(clubIds).orElse(List.of()));
            Map<String, ClubGroup> clubGroups = clubGroupRepository.findAllById(addedClubGroupIds).stream()
                    .collect(Collectors.toMap(ClubGroup::getId, g -> g, (a, b) -> a));
            for (String clubGroupId : addedClubGroupIds) {
                ClubGroup group = clubGroups.get(clubGroupId);
                if (group == null || !allowedClubIds.contains(group.getClubId())
                        || !isActiveClubMember(userId, group.getClubId())) {
                    throw new ForbiddenOperationException("Club group " + clubGroupId
                            + " does not belong to a club this training is shared with");
                }
            }
        }
    }

    /**
     * Nolio sync state is written by the sync services only. A client-supplied (or copied)
     * {@code nolioWorkoutId} would make deleting this training delete that remote workout.
     */
    private static void resetNolioState(Training training) {
        training.setNolioWorkoutId(null);
        training.setNolioRemoteId(null);
        training.setNolioSyncStatus(NolioSyncStatus.NONE);
        training.setNolioLastSyncedAt(null);
        training.setNolioSyncError(null);
    }

    private static List<String> newIds(List<String> requested, List<String> current) {
        if (requested == null) return List.of();
        return requested.stream()
                .filter(id -> id != null && !current.contains(id))
                .distinct()
                .toList();
    }

    private boolean isActiveClubMember(String userId, String clubId) {
        return userId != null && membershipRepository.findByClubIdAndUserId(clubId, userId)
                .map(m -> m.getStatus() == ClubMemberStatus.ACTIVE)
                .orElse(false);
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
        return toggleFavorite(training);
    }

    /** {@link #toggleFavorite(String)} for a training the caller already loaded. */
    public Training toggleFavorite(Training training) {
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
        return setTags(training, tags);
    }

    /** {@link #setTags(String, List)} for a training the caller already loaded. */
    public Training setTags(Training training, List<String> tags) {
        training.setTags(normalizeTags(tags));
        return trainingRepository.save(training);
    }

    /**
     * Delete a training.
     */
    public void deleteTraining(String trainingId) {
        Training training = trainingRepository.findById(trainingId)
                .orElseThrow(() -> new ResourceNotFoundException("Training", trainingId));
        deleteTraining(training);
    }

    /** {@link #deleteTraining(String)} for a training the caller already loaded. */
    public void deleteTraining(Training training) {
        String nolioWorkoutId = training.getNolioWorkoutId();
        String ownerId = training.getCreatedBy();

        trainingRepository.deleteById(training.getId());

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
