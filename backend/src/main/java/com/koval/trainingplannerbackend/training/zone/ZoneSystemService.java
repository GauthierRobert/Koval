package com.koval.trainingplannerbackend.training.zone;

import com.koval.trainingplannerbackend.club.membership.ClubMemberRole;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.training.group.GroupService;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Manages training zone systems: CRUD, default selection, and access control across coach, athlete, and club relationships.
 */
@Service
public class ZoneSystemService {

    private static final long CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

    private final ZoneSystemRepository zoneSystemRepository;
    private final GroupService groupService;
    private final ClubMembershipRepository clubMembershipRepository;
    private final MongoTemplate mongoTemplate;

    private record CacheEntry(List<ZoneSystem> value, long timestamp) {
        boolean isExpired() {
            return System.currentTimeMillis() - timestamp > CACHE_TTL_MS;
        }
    }

    private final Map<String, CacheEntry> defaultZoneCache = new ConcurrentHashMap<>();

    public ZoneSystemService(ZoneSystemRepository zoneSystemRepository, GroupService groupService,
                             ClubMembershipRepository clubMembershipRepository, MongoTemplate mongoTemplate) {
        this.zoneSystemRepository = zoneSystemRepository;
        this.groupService = groupService;
        this.clubMembershipRepository = clubMembershipRepository;
        this.mongoTemplate = mongoTemplate;
    }

    /**
     * Creates a new zone system, sets its timestamps, persists it, and invalidates the default zone cache for the coach.
     *
     * @param zoneSystem the zone system to create
     * @return the persisted zone system with generated ID and timestamps
     */
    @CacheEvict(value = "coachZoneSystems", key = "#zoneSystem.coachId")
    public ZoneSystem createZoneSystem(ZoneSystem zoneSystem) {
        // Never honour a client-supplied id on create: save() would overwrite that document.
        zoneSystem.setId(null);
        validate(zoneSystem);
        zoneSystem.setCreatedAt(LocalDateTime.now());
        zoneSystem.setUpdatedAt(LocalDateTime.now());
        boolean isDefault = Boolean.TRUE.equals(zoneSystem.getDefaultForSport());
        zoneSystem.setDefaultForSport(isDefault);
        ZoneSystem saved = zoneSystemRepository.save(zoneSystem);
        if (isDefault) {
            unsetPreviousDefault(saved.getCoachId(), saved, saved.getId());
        }
        defaultZoneCache.remove(zoneSystem.getCoachId());
        return saved;
    }

    /**
     * Updates an existing zone system with the provided field values. The coach ID cannot be changed.
     *
     * @param id      the ID of the zone system to update
     * @param updates a zone system object carrying the new field values
     * @return the updated and persisted zone system
     * @throws ResourceNotFoundException if the zone system is not found
     * @throws ForbiddenOperationException if {@code updates.coachId} is not the owner
     * @throws ValidationException if the new content is malformed
     */
    @CacheEvict(value = "coachZoneSystems", key = "#updates.coachId")
    public ZoneSystem updateZoneSystem(String id, ZoneSystem updates) {
        ZoneSystem existing = getOwnedZoneSystem(id, updates.getCoachId());
        validate(updates);

        applyUpdates(existing, updates);
        ZoneSystem saved = zoneSystemRepository.save(existing);
        if (Boolean.TRUE.equals(saved.getDefaultForSport())) {
            unsetPreviousDefault(saved.getCoachId(), saved, saved.getId());
        }
        defaultZoneCache.remove(existing.getCoachId());
        return saved;
    }

    /**
     * Deletes a zone system after verifying ownership by the given coach.
     *
     * @param id      the ID of the zone system to delete
     * @param coachId the ID of the coach who must own the zone system
     * @throws IllegalArgumentException if the zone system is not found or does not belong to the coach
     */
    @CacheEvict(value = "coachZoneSystems", key = "#coachId")
    public void deleteZoneSystem(String id, String coachId) {
        getOwnedZoneSystem(id, coachId);
        zoneSystemRepository.deleteById(id);
        defaultZoneCache.remove(coachId);
        // Athletes' custom reference values are keyed by zone system id: drop the orphans.
        String field = "customZoneReferenceValues." + id;
        mongoTemplate.updateMulti(Query.query(Criteria.where(field).exists(true)),
                new Update().unset(field), "users");
    }

    /**
     * Returns all zone systems belonging to a coach.
     *
     * @param coachId the coach's user ID
     * @return the list of zone systems owned by the coach
     */
    @Cacheable(value = "coachZoneSystems", key = "#coachId")
    public List<ZoneSystem> getZoneSystemsForCoach(String coachId) {
        return zoneSystemRepository.findByCoachId(coachId);
    }

    /**
     * Returns the first zone system matching a coach ID and name.
     *
     * @param coachId the coach's user ID
     * @param name    the zone system name to search for
     * @return the matching zone system
     * @throws IllegalArgumentException if no zone system matches the coach and name
     */
    public ZoneSystem getZoneSystemsForCoach(String coachId, String name) {
        return zoneSystemRepository.findByCoachIdAndName(coachId, name).stream().findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("ZoneSystem does not exist for this coach and name"));
    }

    /**
     * Retrieves a zone system by its ID.
     *
     * @param id the zone system ID
     * @return the zone system
     * @throws IllegalArgumentException if the zone system is not found
     */
    public ZoneSystem getZoneSystem(String id) {
        return zoneSystemRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("ZoneSystem not found: " + id));
    }

    /**
     * Retrieves a zone system by ID, verifying that the user has access as owner, athlete, or club member.
     *
     * @param id     the zone system ID
     * @param userId the user requesting access
     * @return the zone system if access is granted
     * @throws AccessDeniedException if the user does not have access
     */
    public ZoneSystem getZoneSystemWithAccess(String id, String userId) {
        ZoneSystem zs = getZoneSystem(id);
        if (!canAccess(zs, userId)) {
            throw new AccessDeniedException("You do not have access to this zone system");
        }
        return zs;
    }

    /**
     * Checks a zone system id a client wants to attach to a training. Returns the id to store:
     * {@code null} when it is blank, no longer exists or is a heart-rate system (resolution then
     * falls back to defaults, as it already does for a system deleted later).
     *
     * @throws ForbiddenOperationException if the system exists but the user cannot access it
     */
    public String checkAttachableZoneSystemId(String zoneSystemId, String userId) {
        if (zoneSystemId == null || zoneSystemId.isBlank()) return null;
        Optional<ZoneSystem> zs = zoneSystemRepository.findById(zoneSystemId);
        if (zs.isEmpty()) return null;
        if (!canAccess(zs.get(), userId)) {
            throw new ForbiddenOperationException("You do not have access to zone system " + zoneSystemId);
        }
        // Workout targets are % of FTP / pace / CSS: a heart-rate system cannot resolve them.
        return isWorkoutTargetSystem(zs.get()) ? zoneSystemId : null;
    }

    /**
     * Returns the zone system an athlete may store a custom reference value for: it must exist,
     * be accessible to them, and be anchored on a {@code CUSTOM} reference.
     *
     * @throws ResourceNotFoundException if the zone system does not exist
     * @throws AccessDeniedException if the user cannot access it
     * @throws ValidationException if it is not a CUSTOM zone system
     */
    public ZoneSystem requireCustomReferenceTarget(String zoneSystemId, String userId) {
        if (zoneSystemId == null || zoneSystemId.isBlank()) {
            throw new ValidationException("zoneSystemId is required", "ZONE_SYSTEM_ID_REQUIRED");
        }
        ZoneSystem zs = getZoneSystemWithAccess(zoneSystemId, userId);
        if (zs.getReferenceType() != ZoneReferenceType.CUSTOM) {
            throw new ValidationException("Only CUSTOM zone systems take a custom reference value",
                    "ZONE_SYSTEM_NOT_CUSTOM");
        }
        return zs;
    }

    /**
     * True when the user may read and use the zone system: they own it, its owner coaches them,
     * or its owner is a coach/owner of a club where the user is an active member.
     */
    public boolean canAccess(ZoneSystem zs, String userId) {
        String ownerId = zs.getCoachId();
        if (userId == null || ownerId == null) return false;
        if (userId.equals(ownerId)) return true;
        if (groupService.getCoachIdsForAthlete(userId).contains(ownerId)) return true;
        return findClubCoachIds(userId).contains(ownerId);
    }

    /**
     * Every zone system the user can use, deduplicated, in this order: the ones they own (any role,
     * e.g. an athlete's own systems created through MCP), their coaches', then their club coaches'.
     */
    public List<ZoneSystem> getAccessibleZoneSystems(String userId) {
        Map<String, ZoneSystem> byId = new LinkedHashMap<>();
        zoneSystemRepository.findByCoachId(userId).forEach(z -> byId.putIfAbsent(z.getId(), z));
        getZoneSystemsForAthlete(userId).forEach(z -> byId.putIfAbsent(z.getId(), z));
        getZoneSystemsFromClubCoaches(userId).forEach(z -> byId.putIfAbsent(z.getId(), z));
        return new ArrayList<>(byId.values());
    }

    /**
     * The heart-rate zone system to classify the user's {@code sport} sessions with: an accessible
     * heart-rate system for the sport (one marked default first), else the built-in Friel zones
     * ({@link ZoneUtils#getDefaultHeartRateZoneSystem}).
     */
    public ZoneSystem getHeartRateZoneSystem(String userId, SportType sport) {
        List<ZoneSystem> candidates = getAccessibleZoneSystems(userId).stream()
                .filter(z -> z.getSportType() == sport && z.getReferenceType() != null
                        && z.getReferenceType().isHeartRate())
                .toList();
        return candidates.stream().filter(z -> Boolean.TRUE.equals(z.getDefaultForSport())).findFirst()
                .or(() -> candidates.stream().findFirst())
                .orElseGet(() -> ZoneUtils.getDefaultHeartRateZoneSystem(sport));
    }

    /**
     * Sets or unsets a zone system as the default for its sport type. A sport has two independent
     * defaults: one power/pace system (workout targets) and one heart-rate system (session
     * analysis). When setting as default, the previous default of the same kind is unset first.
     *
     * @param zoneSystemId the ID of the zone system to update
     * @param coachId      the coach who must own the zone system
     * @param isDefault    {@code true} to mark as default, {@code false} to unmark
     * @return the updated zone system
     * @throws IllegalArgumentException if the zone system is not found or does not belong to the coach
     */
    @CacheEvict(value = "coachZoneSystems", key = "#coachId")
    public ZoneSystem setDefaultForSport(String zoneSystemId, String coachId, boolean isDefault) {
        ZoneSystem target = getOwnedZoneSystem(zoneSystemId, coachId);

        if (isDefault) {
            unsetPreviousDefault(coachId, target, zoneSystemId);
        }

        target.setDefaultForSport(isDefault);
        target.setUpdatedAt(LocalDateTime.now());
        ZoneSystem saved = zoneSystemRepository.save(target);
        defaultZoneCache.remove(coachId);
        return saved;
    }

    /**
     * Returns the coach's default power/pace zone system for a sport (the one workout zone targets
     * such as "Z2" resolve against), if one exists. A default heart-rate system is never returned.
     *
     * @param coachId   the coach's user ID
     * @param sportType the sport type to look up
     * @return an {@link Optional} containing the default zone system, or empty if none is set
     */
    public Optional<ZoneSystem> getDefaultZoneSystem(String coachId, SportType sportType) {
        return zoneSystemRepository.findByCoachIdAndSportTypeAndDefaultForSportTrue(coachId, sportType).stream()
                .filter(ZoneSystemService::isWorkoutTargetSystem)
                .findFirst();
    }

    /**
     * True for a system workout targets can be resolved against (power, pace, CSS, custom):
     * every reference except heart rate.
     */
    public static boolean isWorkoutTargetSystem(ZoneSystem zs) {
        return zs != null && (zs.getReferenceType() == null || !zs.getReferenceType().isHeartRate());
    }

    /**
     * Returns all default zone systems for a coach, using a time-based cache to reduce database lookups.
     *
     * @param coachId the coach's user ID
     * @return the list of default zone systems across all sport types
     */
    public List<ZoneSystem> getDefaultZoneSystems(String coachId) {
        CacheEntry entry = defaultZoneCache.get(coachId);
        if (entry != null && !entry.isExpired()) {
            return entry.value();
        }
        List<ZoneSystem> result = zoneSystemRepository.findByCoachIdAndDefaultForSportTrue(coachId);
        defaultZoneCache.put(coachId, new CacheEntry(result, System.currentTimeMillis()));
        return result;
    }

    /**
     * Returns all zone systems from coaches who coach the given athlete (via group relationships).
     *
     * @param athleteId the athlete's user ID
     * Not cached: the result depends on coaching relationships that change elsewhere, and a stale
     * list would keep showing a deleted system or one the athlete no longer has access to.
     *
     * @return the list of zone systems from the athlete's coaches, or an empty list if the athlete has no coaches
     */
    public List<ZoneSystem> getZoneSystemsForAthlete(String athleteId) {
        List<String> coachIds = groupService.getCoachIdsForAthlete(athleteId);
        if (coachIds.isEmpty()) return List.of();
        return zoneSystemRepository.findByCoachIdIn(coachIds);
    }

    /**
     * Returns zone systems from all coaches/owners of clubs where the user is an active member.
     * Not cached, for the same reason as {@link #getZoneSystemsForAthlete(String)}.
     */
    public List<ZoneSystem> getZoneSystemsFromClubCoaches(String userId) {
        List<String> clubCoachIds = findClubCoachIds(userId);
        if (clubCoachIds.isEmpty()) return List.of();
        return zoneSystemRepository.findByCoachIdIn(clubCoachIds);
    }

    /**
     * Copies all mutable fields from {@code updates} onto {@code existing} and sets the updated timestamp.
     */
    private void applyUpdates(ZoneSystem existing, ZoneSystem updates) {
        existing.setName(updates.getName());
        existing.setSportType(updates.getSportType());
        existing.setReferenceType(updates.getReferenceType());
        existing.setReferenceName(updates.getReferenceName());
        existing.setReferenceUnit(updates.getReferenceUnit());
        existing.setZones(new ArrayList<>(updates.getZones()));
        existing.setDefaultForSport(Boolean.TRUE.equals(updates.getDefaultForSport()));
        existing.setAnnotations(updates.getAnnotations());
        existing.setUpdatedAt(LocalDateTime.now());
    }

    /**
     * Retrieves a zone system by ID and verifies it belongs to the given coach.
     */
    private ZoneSystem getOwnedZoneSystem(String zoneSystemId, String coachId) {
        ZoneSystem zoneSystem = zoneSystemRepository.findById(zoneSystemId)
                .orElseThrow(() -> new ResourceNotFoundException("ZoneSystem not found: " + zoneSystemId));

        if (!Objects.equals(zoneSystem.getCoachId(), coachId)) {
            throw new ForbiddenOperationException("ZoneSystem does not belong to this coach");
        }
        return zoneSystem;
    }

    /**
     * Un-defaults the coach's current default of the same sport and kind (power/pace or heart
     * rate) as {@code newDefault}, excluding the specified zone system ID.
     */
    private void unsetPreviousDefault(String coachId, ZoneSystem newDefault, String excludeId) {
        boolean heartRate = !isWorkoutTargetSystem(newDefault);
        zoneSystemRepository.findByCoachIdAndSportTypeAndDefaultForSportTrue(coachId, newDefault.getSportType()).stream()
                .filter(current -> !current.getId().equals(excludeId))
                .filter(current -> !isWorkoutTargetSystem(current) == heartRate)
                .forEach(current -> {
                    current.setDefaultForSport(false);
                    current.setUpdatedAt(LocalDateTime.now());
                    zoneSystemRepository.save(current);
                });
    }

    /**
     * Collects the user IDs of active coaches/owners of the clubs where the user is an active
     * member, excluding the user.
     */
    private List<String> findClubCoachIds(String userId) {
        List<String> clubIds = clubMembershipRepository.findByUserId(userId).stream()
                .filter(m -> m.getStatus() == ClubMemberStatus.ACTIVE)
                .map(ClubMembership::getClubId)
                .toList();
        if (clubIds.isEmpty()) return List.of();
        return clubMembershipRepository.findByClubIdInAndStatus(clubIds, ClubMemberStatus.ACTIVE).stream()
                .filter(m -> m.getRole() == ClubMemberRole.COACH || m.getRole() == ClubMemberRole.OWNER)
                .map(ClubMembership::getUserId)
                .filter(id -> !id.equals(userId))
                .distinct()
                .toList();
    }

    /** Rejects a zone system that the zone math cannot work with. */
    private static void validate(ZoneSystem zs) {
        if (zs.getName() == null || zs.getName().isBlank()) {
            throw new ValidationException("Zone system name is required", "ZONE_NAME_REQUIRED");
        }
        if (zs.getSportType() == null) {
            throw new ValidationException("Zone system sportType is required", "ZONE_SPORT_REQUIRED");
        }
        if (zs.getReferenceType() == null) {
            throw new ValidationException("Zone system referenceType is required", "ZONE_REFERENCE_REQUIRED");
        }
        if (zs.getZones() == null || zs.getZones().isEmpty()) {
            throw new ValidationException("A zone system needs at least one zone", "ZONES_REQUIRED");
        }
        for (Zone z : zs.getZones()) {
            if (z == null || z.label() == null || z.label().isBlank()) {
                throw new ValidationException("Every zone needs a label", "ZONE_LABEL_REQUIRED");
            }
            if (z.low() < 0 || z.high() < z.low()) {
                throw new ValidationException("Zone " + z.label() + " has invalid bounds " + z.low() + "-" + z.high(),
                        "ZONE_BOUNDS_INVALID");
            }
            if (z.target() != null && (z.target() < z.low() || z.target() > z.high())) {
                throw new ValidationException("Zone " + z.label() + " target " + z.target()
                        + " is outside its bounds " + z.low() + "-" + z.high(), "ZONE_TARGET_INVALID");
            }
        }
        // A value belongs to the last zone whose low it reaches: lows must go up, zone after zone.
        for (int i = 1; i < zs.getZones().size(); i++) {
            Zone prev = zs.getZones().get(i - 1);
            Zone z = zs.getZones().get(i);
            if (z.low() <= prev.low()) {
                throw new ValidationException("Zones must be ordered from easiest to hardest: " + z.label()
                        + " starts at " + z.low() + "%, not above " + prev.label() + " (" + prev.low() + "%)",
                        "ZONES_NOT_ORDERED");
            }
        }
    }
}
