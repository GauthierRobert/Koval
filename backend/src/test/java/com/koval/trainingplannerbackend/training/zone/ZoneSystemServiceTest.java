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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.security.access.AccessDeniedException;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ZoneSystemServiceTest {

    private static final String COACH = "coach-1";
    private static final String ATHLETE = "athlete-1";

    @Mock private ZoneSystemRepository repository;
    @Mock private GroupService groupService;
    @Mock private ClubMembershipRepository clubMembershipRepository;
    @Mock private MongoTemplate mongoTemplate;

    private ZoneSystemService service;

    @BeforeEach
    void setUp() {
        service = new ZoneSystemService(repository, groupService, clubMembershipRepository, mongoTemplate);
        lenient().when(repository.save(any(ZoneSystem.class))).thenAnswer(inv -> {
            ZoneSystem zs = inv.getArgument(0);
            if (zs.getId() == null) zs.setId("generated");
            return zs;
        });
    }

    private static ZoneSystem zs(String id, String coachId) {
        ZoneSystem z = new ZoneSystem();
        z.setId(id);
        z.setCoachId(coachId);
        z.setName("Power " + id);
        z.setSportType(SportType.CYCLING);
        z.setReferenceType(ZoneReferenceType.FTP);
        z.setZones(new ArrayList<>(List.of(new Zone("Z1", 0, 55, null), new Zone("Z2", 56, 75, "endurance"))));
        return z;
    }

    private static ClubMembership membership(String clubId, String userId, ClubMemberRole role,
                                             ClubMemberStatus status) {
        ClubMembership m = new ClubMembership();
        m.setClubId(clubId);
        m.setUserId(userId);
        m.setRole(role);
        m.setStatus(status);
        return m;
    }

    // --- create ---

    @Test
    void createZoneSystem_givenClientId_dropsIdAndSetsTimestamps() {
        ZoneSystem input = zs("victim-id", COACH);
        input.setCreatedAt(LocalDateTime.of(2000, 1, 1, 0, 0));

        ZoneSystem saved = service.createZoneSystem(input);

        assertThat(saved.getId()).isEqualTo("generated");
        assertThat(saved.getCreatedAt()).isAfter(LocalDateTime.of(2020, 1, 1, 0, 0));
        assertThat(saved.getDefaultForSport()).isFalse();
        verify(repository, never()).findByCoachIdAndSportTypeAndDefaultForSportTrue(anyString(), any());
    }

    @Test
    void createZoneSystem_givenNullDefaultFlag_storesFalse() {
        ZoneSystem input = zs(null, COACH);
        input.setDefaultForSport(null);

        assertThat(service.createZoneSystem(input).getDefaultForSport()).isFalse();
    }

    @Test
    void createZoneSystem_givenDefault_unsetsPreviousDefaultsOfSameSport() {
        ZoneSystem previous = zs("old", COACH);
        previous.setDefaultForSport(true);
        when(repository.findByCoachIdAndSportTypeAndDefaultForSportTrue(COACH, SportType.CYCLING))
                .thenAnswer(inv -> List.of(previous, zs("generated", COACH)));
        ZoneSystem input = zs(null, COACH);
        input.setDefaultForSport(true);

        ZoneSystem saved = service.createZoneSystem(input);

        assertThat(saved.getDefaultForSport()).isTrue();
        assertThat(previous.getDefaultForSport()).isFalse();
        verify(repository).save(previous);
        verify(repository, times(2)).save(any(ZoneSystem.class));
    }

    static Stream<org.junit.jupiter.params.provider.Arguments> invalidZoneSystems() {
        return Stream.of(
                invalid("ZONE_NAME_REQUIRED", z -> z.setName(null)),
                invalid("ZONE_NAME_REQUIRED", z -> z.setName("   ")),
                invalid("ZONE_SPORT_REQUIRED", z -> z.setSportType(null)),
                invalid("ZONE_REFERENCE_REQUIRED", z -> z.setReferenceType(null)),
                invalid("ZONES_REQUIRED", z -> z.setZones(null)),
                invalid("ZONES_REQUIRED", z -> z.setZones(new ArrayList<>())),
                invalid("ZONE_LABEL_REQUIRED", z -> z.getZones().add(null)),
                invalid("ZONE_LABEL_REQUIRED", z -> z.getZones().add(new Zone(null, 1, 2, null))),
                invalid("ZONE_LABEL_REQUIRED", z -> z.getZones().add(new Zone(" ", 1, 2, null))),
                invalid("ZONE_BOUNDS_INVALID", z -> z.getZones().add(new Zone("Z9", -1, 10, null))),
                invalid("ZONE_BOUNDS_INVALID", z -> z.getZones().add(new Zone("Z9", 50, 40, null))));
    }

    private static org.junit.jupiter.params.provider.Arguments invalid(String code, Consumer<ZoneSystem> mutation) {
        return org.junit.jupiter.params.provider.Arguments.of(code, mutation);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidZoneSystems")
    void createZoneSystem_givenInvalidContent_throwsValidationWithCode(String code, Consumer<ZoneSystem> mutation) {
        ZoneSystem input = zs(null, COACH);
        mutation.accept(input);

        assertThatThrownBy(() -> service.createZoneSystem(input))
                .isInstanceOf(ValidationException.class)
                .extracting(e -> ((ValidationException) e).getCode()).isEqualTo(code);
        verify(repository, never()).save(any());
    }

    @Test
    void createZoneSystem_givenSingleValueZone_isAccepted() {
        ZoneSystem input = zs(null, COACH);
        input.setZones(new ArrayList<>(List.of(new Zone("Z0", 0, 0, null))));

        assertThat(service.createZoneSystem(input).getZones()).hasSize(1);
    }

    // --- update ---

    @Test
    void updateZoneSystem_givenOwner_copiesMutableFieldsAndKeepsCreatedAt() {
        ZoneSystem existing = zs("z1", COACH);
        LocalDateTime created = LocalDateTime.of(2025, 1, 1, 0, 0);
        existing.setCreatedAt(created);
        when(repository.findById("z1")).thenReturn(Optional.of(existing));
        ZoneSystem updates = zs("ignored", COACH);
        updates.setName("Run pace");
        updates.setSportType(SportType.RUNNING);
        updates.setReferenceType(ZoneReferenceType.THRESHOLD_PACE);
        updates.setReferenceName("LT pace");
        updates.setReferenceUnit("sec/km");
        updates.setAnnotations("notes");
        updates.setDefaultForSport(null);
        updates.setCreatedAt(LocalDateTime.of(2030, 1, 1, 0, 0));

        ZoneSystem saved = service.updateZoneSystem("z1", updates);

        assertThat(saved).isSameAs(existing);
        assertThat(saved.getId()).isEqualTo("z1");
        assertThat(saved.getCreatedAt()).isEqualTo(created);
        assertThat(saved.getName()).isEqualTo("Run pace");
        assertThat(saved.getSportType()).isEqualTo(SportType.RUNNING);
        assertThat(saved.getReferenceType()).isEqualTo(ZoneReferenceType.THRESHOLD_PACE);
        assertThat(saved.getReferenceName()).isEqualTo("LT pace");
        assertThat(saved.getReferenceUnit()).isEqualTo("sec/km");
        assertThat(saved.getAnnotations()).isEqualTo("notes");
        assertThat(saved.getDefaultForSport()).isFalse();
        assertThat(saved.getZones()).isEqualTo(updates.getZones()).isNotSameAs(updates.getZones());
    }

    @Test
    void updateZoneSystem_givenDefault_unsetsOtherDefaultsButNotItself() {
        ZoneSystem existing = zs("z1", COACH);
        ZoneSystem other = zs("z2", COACH);
        other.setDefaultForSport(true);
        when(repository.findById("z1")).thenReturn(Optional.of(existing));
        when(repository.findByCoachIdAndSportTypeAndDefaultForSportTrue(COACH, SportType.CYCLING))
                .thenReturn(List.of(existing, other));
        ZoneSystem updates = zs(null, COACH);
        updates.setDefaultForSport(true);

        service.updateZoneSystem("z1", updates);

        assertThat(existing.getDefaultForSport()).isTrue();
        assertThat(other.getDefaultForSport()).isFalse();
    }

    @Test
    void updateZoneSystem_givenOtherCoach_throwsForbidden() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", "someone-else")));

        assertThatThrownBy(() -> service.updateZoneSystem("z1", zs(null, COACH)))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void updateZoneSystem_givenNoCoachIdInUpdates_throwsForbidden() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", COACH)));

        assertThatThrownBy(() -> service.updateZoneSystem("z1", zs(null, null)))
                .isInstanceOf(ForbiddenOperationException.class);
    }

    @Test
    void updateZoneSystem_givenUnknownId_throwsNotFound() {
        when(repository.findById("missing")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.updateZoneSystem("missing", zs(null, COACH)))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void updateZoneSystem_givenInvalidContent_throwsValidationWithoutSaving() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", COACH)));
        ZoneSystem updates = zs(null, COACH);
        updates.setZones(List.of());

        assertThatThrownBy(() -> service.updateZoneSystem("z1", updates))
                .isInstanceOf(ValidationException.class);
        verify(repository, never()).save(any());
    }

    // --- delete ---

    @Test
    void deleteZoneSystem_givenOwner_deletesAndUnsetsAthleteCustomReferences() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", COACH)));

        service.deleteZoneSystem("z1", COACH);

        verify(repository).deleteById("z1");
        ArgumentCaptor<Query> query = ArgumentCaptor.forClass(Query.class);
        ArgumentCaptor<Update> update = ArgumentCaptor.forClass(Update.class);
        verify(mongoTemplate).updateMulti(query.capture(), update.capture(), eq("users"));
        assertThat(query.getValue().getQueryObject().toJson()).contains("customZoneReferenceValues.z1");
        assertThat(update.getValue().getUpdateObject().toJson())
                .contains("$unset").contains("customZoneReferenceValues.z1");
    }

    @Test
    void deleteZoneSystem_givenOtherCoach_throwsForbiddenAndDeletesNothing() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", "someone-else")));

        assertThatThrownBy(() -> service.deleteZoneSystem("z1", COACH))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(repository, never()).deleteById(anyString());
        verifyNoInteractions(mongoTemplate);
    }

    @Test
    void deleteZoneSystem_givenUnknownId_throwsNotFound() {
        when(repository.findById("missing")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.deleteZoneSystem("missing", COACH))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    // --- lookups ---

    @Test
    void getZoneSystemsForCoachByName_givenMatch_returnsIt() {
        ZoneSystem z = zs("z1", COACH);
        when(repository.findByCoachIdAndName(COACH, "Power z1")).thenReturn(Optional.of(z));

        assertThat(service.getZoneSystemsForCoach(COACH, "Power z1")).isSameAs(z);
    }

    @Test
    void getZoneSystemsForCoachByName_givenNoMatch_throwsNotFound() {
        when(repository.findByCoachIdAndName(COACH, "nope")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getZoneSystemsForCoach(COACH, "nope"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void getZoneSystem_givenUnknownId_throwsNotFound() {
        when(repository.findById("missing")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getZoneSystem("missing"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    // --- access ---

    @Test
    void canAccess_givenOwner_returnsTrueWithoutRelationshipLookups() {
        assertThat(service.canAccess(zs("z1", COACH), COACH)).isTrue();
        verifyNoInteractions(groupService, clubMembershipRepository);
    }

    @Test
    void canAccess_givenNullUserOrOwner_returnsFalse() {
        assertThat(service.canAccess(zs("z1", COACH), null)).isFalse();
        assertThat(service.canAccess(zs("z1", null), ATHLETE)).isFalse();
    }

    @Test
    void canAccess_givenAthleteOfOwner_returnsTrue() {
        when(groupService.getCoachIdsForAthlete(ATHLETE)).thenReturn(List.of(COACH));

        assertThat(service.canAccess(zs("z1", COACH), ATHLETE)).isTrue();
    }

    @Test
    void canAccess_givenActiveMemberOfClubCoachedByOwner_returnsTrue() {
        when(groupService.getCoachIdsForAthlete(ATHLETE)).thenReturn(List.of());
        when(clubMembershipRepository.findByUserId(ATHLETE)).thenReturn(List.of(
                membership("club-1", ATHLETE, ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE)));
        when(clubMembershipRepository.findByClubIdInAndStatus(List.of("club-1"), ClubMemberStatus.ACTIVE))
                .thenReturn(List.of(membership("club-1", COACH, ClubMemberRole.COACH, ClubMemberStatus.ACTIVE)));

        assertThat(service.canAccess(zs("z1", COACH), ATHLETE)).isTrue();
    }

    @Test
    void canAccess_givenOwnerIsOnlyPlainMemberOrAdminOfClub_returnsFalse() {
        when(groupService.getCoachIdsForAthlete(ATHLETE)).thenReturn(List.of());
        when(clubMembershipRepository.findByUserId(ATHLETE)).thenReturn(List.of(
                membership("club-1", ATHLETE, ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE)));
        when(clubMembershipRepository.findByClubIdInAndStatus(List.of("club-1"), ClubMemberStatus.ACTIVE))
                .thenReturn(List.of(
                        membership("club-1", COACH, ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE),
                        membership("club-1", "admin", ClubMemberRole.ADMIN, ClubMemberStatus.ACTIVE)));

        assertThat(service.canAccess(zs("z1", COACH), ATHLETE)).isFalse();
        assertThat(service.canAccess(zs("z2", "admin"), ATHLETE)).isFalse();
    }

    @Test
    void canAccess_givenPendingClubMembership_returnsFalse() {
        when(groupService.getCoachIdsForAthlete(ATHLETE)).thenReturn(List.of());
        when(clubMembershipRepository.findByUserId(ATHLETE)).thenReturn(List.of(
                membership("club-1", ATHLETE, ClubMemberRole.MEMBER, ClubMemberStatus.PENDING)));

        assertThat(service.canAccess(zs("z1", COACH), ATHLETE)).isFalse();
        verify(clubMembershipRepository, never()).findByClubIdInAndStatus(anyList(), any());
    }

    @Test
    void getZoneSystemWithAccess_givenStranger_throwsAccessDenied() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", COACH)));
        when(groupService.getCoachIdsForAthlete(ATHLETE)).thenReturn(List.of());
        when(clubMembershipRepository.findByUserId(ATHLETE)).thenReturn(List.of());

        assertThatThrownBy(() -> service.getZoneSystemWithAccess("z1", ATHLETE))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void getZoneSystemWithAccess_givenOwner_returnsSystem() {
        ZoneSystem z = zs("z1", COACH);
        when(repository.findById("z1")).thenReturn(Optional.of(z));

        assertThat(service.getZoneSystemWithAccess("z1", COACH)).isSameAs(z);
    }

    // --- checkAttachableZoneSystemId ---

    @Test
    void checkAttachableZoneSystemId_givenNullOrBlank_returnsNull() {
        assertThat(service.checkAttachableZoneSystemId(null, COACH)).isNull();
        assertThat(service.checkAttachableZoneSystemId("  ", COACH)).isNull();
        verifyNoInteractions(repository);
    }

    @Test
    void checkAttachableZoneSystemId_givenDeletedSystem_returnsNull() {
        when(repository.findById("gone")).thenReturn(Optional.empty());

        assertThat(service.checkAttachableZoneSystemId("gone", COACH)).isNull();
    }

    @Test
    void checkAttachableZoneSystemId_givenAccessibleSystem_returnsId() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", COACH)));

        assertThat(service.checkAttachableZoneSystemId("z1", COACH)).isEqualTo("z1");
    }

    @Test
    void checkAttachableZoneSystemId_givenInaccessibleSystem_throwsForbidden() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", COACH)));
        when(groupService.getCoachIdsForAthlete(ATHLETE)).thenReturn(List.of());
        when(clubMembershipRepository.findByUserId(ATHLETE)).thenReturn(List.of());

        assertThatThrownBy(() -> service.checkAttachableZoneSystemId("z1", ATHLETE))
                .isInstanceOf(ForbiddenOperationException.class);
    }

    // --- requireCustomReferenceTarget ---

    @Test
    void requireCustomReferenceTarget_givenBlankId_throwsValidation() {
        assertThatThrownBy(() -> service.requireCustomReferenceTarget(" ", COACH))
                .isInstanceOf(ValidationException.class)
                .extracting(e -> ((ValidationException) e).getCode()).isEqualTo("ZONE_SYSTEM_ID_REQUIRED");
        assertThatThrownBy(() -> service.requireCustomReferenceTarget(null, COACH))
                .isInstanceOf(ValidationException.class);
    }

    @Test
    void requireCustomReferenceTarget_givenNonCustomSystem_throwsValidation() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", COACH)));

        assertThatThrownBy(() -> service.requireCustomReferenceTarget("z1", COACH))
                .isInstanceOf(ValidationException.class)
                .extracting(e -> ((ValidationException) e).getCode()).isEqualTo("ZONE_SYSTEM_NOT_CUSTOM");
    }

    @Test
    void requireCustomReferenceTarget_givenCustomSystem_returnsIt() {
        ZoneSystem z = zs("z1", COACH);
        z.setReferenceType(ZoneReferenceType.CUSTOM);
        when(repository.findById("z1")).thenReturn(Optional.of(z));

        assertThat(service.requireCustomReferenceTarget("z1", COACH)).isSameAs(z);
    }

    @Test
    void requireCustomReferenceTarget_givenUnknownId_throwsNotFound() {
        when(repository.findById("missing")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.requireCustomReferenceTarget("missing", COACH))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    // --- accessible lists ---

    @Test
    void getAccessibleZoneSystems_givenOwnCoachAndClubSystems_returnsDeduplicatedInOrder() {
        ZoneSystem own = zs("own", ATHLETE);
        ZoneSystem coachZs = zs("coach", COACH);
        ZoneSystem clubZs = zs("club", "club-coach");
        when(repository.findByCoachId(ATHLETE)).thenReturn(List.of(own));
        when(groupService.getCoachIdsForAthlete(ATHLETE)).thenReturn(List.of(COACH));
        when(repository.findByCoachIdIn(List.of(COACH))).thenReturn(List.of(coachZs));
        when(clubMembershipRepository.findByUserId(ATHLETE)).thenReturn(List.of(
                membership("club-1", ATHLETE, ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE)));
        when(clubMembershipRepository.findByClubIdInAndStatus(List.of("club-1"), ClubMemberStatus.ACTIVE))
                .thenReturn(List.of(
                        membership("club-1", "club-coach", ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE),
                        membership("club-1", COACH, ClubMemberRole.COACH, ClubMemberStatus.ACTIVE),
                        membership("club-1", ATHLETE, ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE)));
        when(repository.findByCoachIdIn(List.of("club-coach", COACH))).thenReturn(List.of(clubZs, coachZs));

        List<ZoneSystem> result = service.getAccessibleZoneSystems(ATHLETE);

        assertThat(result).extracting(ZoneSystem::getId).containsExactly("own", "coach", "club");
    }

    @Test
    void getZoneSystemsForAthlete_givenNoCoaches_returnsEmptyWithoutQuery() {
        when(groupService.getCoachIdsForAthlete(ATHLETE)).thenReturn(List.of());

        assertThat(service.getZoneSystemsForAthlete(ATHLETE)).isEmpty();
        verify(repository, never()).findByCoachIdIn(anyList());
    }

    @Test
    void getZoneSystemsFromClubCoaches_givenClubWhereUserIsOnlyCoach_excludesSelfAndReturnsEmpty() {
        when(clubMembershipRepository.findByUserId(COACH)).thenReturn(List.of(
                membership("club-1", COACH, ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE)));
        when(clubMembershipRepository.findByClubIdInAndStatus(List.of("club-1"), ClubMemberStatus.ACTIVE))
                .thenReturn(List.of(membership("club-1", COACH, ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE)));

        assertThat(service.getZoneSystemsFromClubCoaches(COACH)).isEmpty();
        verify(repository, never()).findByCoachIdIn(anyList());
    }

    @Test
    void getZoneSystemsFromClubCoaches_givenCoachInSeveralClubs_queriesEachCoachOnce() {
        when(clubMembershipRepository.findByUserId(ATHLETE)).thenReturn(List.of(
                membership("c1", ATHLETE, ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE),
                membership("c2", ATHLETE, ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE)));
        when(clubMembershipRepository.findByClubIdInAndStatus(List.of("c1", "c2"), ClubMemberStatus.ACTIVE))
                .thenReturn(List.of(
                        membership("c1", COACH, ClubMemberRole.COACH, ClubMemberStatus.ACTIVE),
                        membership("c2", COACH, ClubMemberRole.OWNER, ClubMemberStatus.ACTIVE)));
        when(repository.findByCoachIdIn(List.of(COACH))).thenReturn(List.of(zs("z1", COACH)));

        assertThat(service.getZoneSystemsFromClubCoaches(ATHLETE)).hasSize(1);
    }

    // --- defaults ---

    @Test
    void setDefaultForSport_givenTrue_unsetsPreviousAndMarksTarget() {
        ZoneSystem target = zs("z1", COACH);
        ZoneSystem previous = zs("z0", COACH);
        previous.setDefaultForSport(true);
        when(repository.findById("z1")).thenReturn(Optional.of(target));
        when(repository.findByCoachIdAndSportTypeAndDefaultForSportTrue(COACH, SportType.CYCLING))
                .thenReturn(List.of(previous));

        ZoneSystem saved = service.setDefaultForSport("z1", COACH, true);

        assertThat(saved.getDefaultForSport()).isTrue();
        assertThat(previous.getDefaultForSport()).isFalse();
        verify(repository).save(previous);
    }

    @Test
    void setDefaultForSport_givenFalse_unmarksWithoutTouchingOthers() {
        ZoneSystem target = zs("z1", COACH);
        target.setDefaultForSport(true);
        when(repository.findById("z1")).thenReturn(Optional.of(target));

        ZoneSystem saved = service.setDefaultForSport("z1", COACH, false);

        assertThat(saved.getDefaultForSport()).isFalse();
        verify(repository, never()).findByCoachIdAndSportTypeAndDefaultForSportTrue(anyString(), any());
    }

    @Test
    void setDefaultForSport_givenOtherCoach_throwsForbidden() {
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", "someone-else")));

        assertThatThrownBy(() -> service.setDefaultForSport("z1", COACH, true))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void getDefaultZoneSystem_delegatesToRepository() {
        ZoneSystem z = zs("z1", COACH);
        when(repository.findByCoachIdAndSportTypeAndDefaultForSportTrue(COACH, SportType.RUNNING))
                .thenReturn(List.of(z));

        assertThat(service.getDefaultZoneSystem(COACH, SportType.RUNNING)).containsSame(z);
    }

    @Test
    void getDefaultZoneSystem_givenHeartRateDefault_skipsIt() {
        ZoneSystem hr = zs("hr", COACH);
        hr.setReferenceType(ZoneReferenceType.THRESHOLD_HR);
        ZoneSystem power = zs("p", COACH);
        power.setReferenceType(ZoneReferenceType.FTP);
        when(repository.findByCoachIdAndSportTypeAndDefaultForSportTrue(COACH, SportType.CYCLING))
                .thenReturn(List.of(hr, power));

        assertThat(service.getDefaultZoneSystem(COACH, SportType.CYCLING)).containsSame(power);
    }

    @Test
    void setDefaultForSport_givenHeartRateSystem_keepsThePowerDefault() {
        ZoneSystem hr = zs("hr", COACH);
        hr.setSportType(SportType.CYCLING);
        hr.setReferenceType(ZoneReferenceType.THRESHOLD_HR);
        ZoneSystem power = zs("p", COACH);
        power.setSportType(SportType.CYCLING);
        power.setReferenceType(ZoneReferenceType.FTP);
        power.setDefaultForSport(true);
        when(repository.findById("hr")).thenReturn(Optional.of(hr));
        when(repository.findByCoachIdAndSportTypeAndDefaultForSportTrue(COACH, SportType.CYCLING))
                .thenReturn(List.of(power));
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        service.setDefaultForSport("hr", COACH, true);

        assertThat(power.getDefaultForSport()).isTrue();
        assertThat(hr.getDefaultForSport()).isTrue();
    }

    @Test
    void getDefaultZoneSystems_givenRepeatedCalls_hitsRepositoryOnce() {
        when(repository.findByCoachIdAndDefaultForSportTrue(COACH)).thenReturn(List.of(zs("z1", COACH)));

        service.getDefaultZoneSystems(COACH);
        List<ZoneSystem> second = service.getDefaultZoneSystems(COACH);

        assertThat(second).hasSize(1);
        verify(repository, times(1)).findByCoachIdAndDefaultForSportTrue(COACH);
    }

    @Test
    void getDefaultZoneSystems_givenWriteForCoach_invalidatesCache() {
        when(repository.findByCoachIdAndDefaultForSportTrue(COACH)).thenReturn(List.of());
        when(repository.findById("z1")).thenReturn(Optional.of(zs("z1", COACH)));

        service.getDefaultZoneSystems(COACH);
        service.createZoneSystem(zs(null, COACH));
        service.getDefaultZoneSystems(COACH);
        service.setDefaultForSport("z1", COACH, false);
        service.getDefaultZoneSystems(COACH);
        service.deleteZoneSystem("z1", COACH);
        service.getDefaultZoneSystems(COACH);

        verify(repository, times(4)).findByCoachIdAndDefaultForSportTrue(COACH);
    }

    @Test
    void getDefaultZoneSystems_givenWriteForAnotherCoach_keepsCache() {
        when(repository.findByCoachIdAndDefaultForSportTrue(COACH)).thenReturn(List.of());

        service.getDefaultZoneSystems(COACH);
        service.createZoneSystem(zs(null, "other-coach"));
        service.getDefaultZoneSystems(COACH);

        verify(repository, times(1)).findByCoachIdAndDefaultForSportTrue(COACH);
    }
}
