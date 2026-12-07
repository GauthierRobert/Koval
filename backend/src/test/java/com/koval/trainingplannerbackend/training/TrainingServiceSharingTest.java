package com.koval.trainingplannerbackend.training;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.group.ClubGroup;
import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioPushService;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioSyncStatus;
import com.koval.trainingplannerbackend.integration.zwift.ZwiftWorkoutService;
import com.koval.trainingplannerbackend.training.group.Group;
import com.koval.trainingplannerbackend.training.group.GroupRepository;
import com.koval.trainingplannerbackend.training.metrics.TrainingMetricsService;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import com.koval.trainingplannerbackend.training.model.Training;
import com.koval.trainingplannerbackend.training.zone.ZoneSystemService;
import org.springframework.context.ApplicationEventPublisher;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Validation of client-supplied clubIds / groupIds / clubGroupIds in {@link TrainingService}. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingServiceSharingTest {

    private static final String USER = "user-1";

    @Mock private TrainingRepository trainingRepository;
    @Mock private TrainingMetricsService metricsService;
    @Mock private ClubMembershipRepository membershipRepository;
    @Mock private ZwiftWorkoutService zwiftWorkoutService;
    @Mock private NolioPushService nolioPushService;
    @Mock private UserService userService;
    @Mock private WorkoutBlockStandardizer blockStandardizer;
    @Mock private GroupRepository groupRepository;
    @Mock private ClubGroupRepository clubGroupRepository;
    @Mock private ZoneSystemService zoneSystemService;
    @Mock private ApplicationEventPublisher eventPublisher;

    private TrainingService service;

    @BeforeEach
    void setUp() {
        service = new TrainingService(trainingRepository, metricsService, membershipRepository,
                zwiftWorkoutService, nolioPushService, userService, new ObjectMapper(), blockStandardizer,
                groupRepository, clubGroupRepository, zoneSystemService, eventPublisher);
        when(trainingRepository.save(any(Training.class))).thenAnswer(i -> i.getArgument(0));
        when(blockStandardizer.standardize(any(), any())).thenReturn(new ArrayList<>());
    }

    private static ClubMembership membership(String clubId, ClubMemberStatus status) {
        ClubMembership m = new ClubMembership();
        m.setClubId(clubId);
        m.setUserId(USER);
        m.setStatus(status);
        return m;
    }

    /** The caller's membership of {@code clubId}, as the batch ACTIVE-membership query sees it. */
    private void member(String clubId, ClubMemberStatus status) {
        ClubMembership m = membership(clubId, status);
        when(membershipRepository.findByUserIdAndClubIdInAndStatus(USER, List.of(clubId), ClubMemberStatus.ACTIVE))
                .thenReturn(status == ClubMemberStatus.ACTIVE ? List.of(m) : List.of());
    }

    private static Training training() {
        Training t = new CyclingTraining();
        t.setTitle("T");
        return t;
    }

    @Test
    void create_withClubWhereCallerIsNotActiveMember_isForbidden() {
        member("club-pending", ClubMemberStatus.PENDING);
        Training t = training();
        t.setClubIds(new ArrayList<>(List.of("club-pending")));

        assertThrows(ForbiddenOperationException.class, () -> service.createTraining(t, USER));
        verify(trainingRepository, never()).save(any());
    }

    @Test
    void create_withForeignCoachGroup_isForbidden() {
        Group foreign = new Group();
        foreign.setId("g-foreign");
        foreign.setCoachId("other-coach");
        when(groupRepository.findByIdIn(List.of("g-foreign"))).thenReturn(List.of(foreign));
        Training t = training();
        t.setGroupIds(new ArrayList<>(List.of("g-foreign")));

        assertThrows(ForbiddenOperationException.class, () -> service.createTraining(t, USER));
    }

    @Test
    void create_withClubGroupOfAnotherClub_isForbidden() {
        member("club-a", ClubMemberStatus.ACTIVE);
        ClubGroup other = new ClubGroup();
        other.setId("cg-b");
        other.setClubId("club-b");
        when(clubGroupRepository.findAllById(List.of("cg-b"))).thenReturn(List.of(other));
        Training t = training();
        t.setClubIds(new ArrayList<>(List.of("club-a")));
        t.setClubGroupIds(new ArrayList<>(List.of("cg-b")));

        assertThrows(ForbiddenOperationException.class, () -> service.createTraining(t, USER));
    }

    @Test
    void create_withValidTargets_succeedsAndResetsNolioState() {
        member("club-a", ClubMemberStatus.ACTIVE);
        ClubGroup cg = new ClubGroup();
        cg.setId("cg-a");
        cg.setClubId("club-a");
        when(clubGroupRepository.findAllById(List.of("cg-a"))).thenReturn(List.of(cg));
        // The club-group check still reads the membership of the group's club.
        when(membershipRepository.findByClubIdAndUserId("club-a", USER))
                .thenReturn(Optional.of(membership("club-a", ClubMemberStatus.ACTIVE)));
        Group own = new Group();
        own.setId("g-own");
        own.setCoachId(USER);
        when(groupRepository.findByIdIn(List.of("g-own"))).thenReturn(List.of(own));
        Training t = training();
        t.setClubIds(new ArrayList<>(List.of("club-a")));
        t.setClubGroupIds(new ArrayList<>(List.of("cg-a")));
        t.setGroupIds(new ArrayList<>(List.of("g-own")));
        t.setNolioWorkoutId("victim-remote-workout");
        t.setNolioSyncStatus(NolioSyncStatus.SYNCED);

        Training saved = service.createTraining(t, USER);

        assertEquals(List.of("club-a"), saved.getClubIds());
        assertNull(saved.getNolioWorkoutId());
        assertEquals(NolioSyncStatus.NONE, saved.getNolioSyncStatus());
    }

    @Test
    void update_keepsExistingClubIdsWithoutRecheckingThem() {
        Training stored = training();
        stored.setId("t-1");
        stored.setCreatedBy(USER);
        stored.setClubIds(new ArrayList<>(List.of("club-legacy")));
        when(trainingRepository.findById("t-1")).thenReturn(Optional.of(stored));
        Training updates = training();
        updates.setClubIds(new ArrayList<>(List.of("club-legacy")));

        service.updateTraining("t-1", updates, USER);

        verify(membershipRepository, never()).findByClubIdAndUserId(eq("club-legacy"), anyString());
        verify(membershipRepository, never()).findByUserIdAndClubIdInAndStatus(any(), any(), any());
    }

    @Test
    void update_addingForeignClub_isForbidden() {
        Training stored = training();
        stored.setId("t-1");
        stored.setCreatedBy(USER);
        when(trainingRepository.findById("t-1")).thenReturn(Optional.of(stored));
        when(membershipRepository.findByUserIdAndClubIdInAndStatus(USER, List.of("club-x"), ClubMemberStatus.ACTIVE))
                .thenReturn(List.of());
        Training updates = training();
        updates.setClubIds(new ArrayList<>(List.of("club-x")));

        assertThrows(ForbiddenOperationException.class, () -> service.updateTraining("t-1", updates, USER));
    }
}
