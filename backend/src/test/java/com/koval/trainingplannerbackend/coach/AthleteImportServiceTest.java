package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.auth.UserRole;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.group.Group;
import com.koval.trainingplannerbackend.training.group.GroupService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AthleteImportServiceTest {

    private static final String COACH_ID = "coach-1";

    @Mock private UserRepository userRepository;
    @Mock private GroupService groupService;
    @Mock private CoachInviteService coachInviteService;
    @Mock private NotificationService notificationService;

    private AthleteImportService service;

    @BeforeEach
    void setUp() {
        service = new AthleteImportService(userRepository, groupService, coachInviteService, notificationService);
    }

    private static User user(String id, UserRole role) {
        User u = new User();
        u.setId(id);
        u.setRole(role);
        u.setDisplayName("Coach Carter");
        return u;
    }

    private static User withEmail(User u, String email) {
        u.setEmail(email);
        return u;
    }

    private static MockMultipartFile csv(String content) {
        return new MockMultipartFile("file", "athletes.csv", "text/csv",
                content.getBytes(StandardCharsets.UTF_8));
    }

    private void stubGroupAndCode(String groupName, String groupId, String code) {
        Group group = new Group();
        group.setId(groupId);
        group.setName(groupName.toLowerCase());
        when(groupService.getOrCreateGroup(eq(groupName), eq(COACH_ID), eq(0))).thenReturn(group);
        InviteCode invite = new InviteCode();
        invite.setCode(code);
        invite.setExpiresAt(LocalDateTime.now().plusDays(30));
        when(coachInviteService.generateInviteCode(eq(COACH_ID), eq(List.of(groupId)), anyInt(), any(), isNull()))
                .thenReturn(invite);
    }

    @Test
    void existingUser_isInvitedNotAddedToGroup() {
        when(userRepository.findById(COACH_ID)).thenReturn(Optional.of(user(COACH_ID, UserRole.COACH)));
        when(userRepository.findIdsByEmailIn(List.of("victim@example.com")))
                .thenReturn(List.of(withEmail(user("victim", UserRole.ATHLETE), "victim@example.com")));
        stubGroupAndCode("Imported", "g-imported", "ABCD2345");

        AthleteImportService.ImportResult result =
                service.importFromCsv(csv("email\nvictim@example.com\n"), COACH_ID);

        verify(groupService, never()).addAthleteToGroup(anyString(), anyString());
        verify(notificationService).sendToUser(eq("victim"), anyString(), contains("ABCD2345"),
                argThat((Map<String, String> data) -> "COACH_INVITE".equals(data.get("type"))));
        assertEquals(0, result.added());
        assertEquals(1, result.invited());
        assertEquals("INVITED", result.rows().getFirst().status());
        assertEquals("ABCD2345", result.inviteCodes().getFirst().code());
    }

    @Test
    void unknownAndKnownEmails_reportIdenticalStatus() {
        when(userRepository.findById(COACH_ID)).thenReturn(Optional.of(user(COACH_ID, UserRole.COACH)));
        when(userRepository.findIdsByEmailIn(List.of("known@example.com", "unknown@example.com")))
                .thenReturn(List.of(withEmail(user("known", UserRole.ATHLETE), "known@example.com")));
        stubGroupAndCode("Imported", "g-imported", "ABCD2345");

        AthleteImportService.ImportResult result = service.importFromCsv(
                csv("known@example.com\nunknown@example.com\n"), COACH_ID);

        assertEquals(2, result.invited());
        assertTrue(result.errors().isEmpty());
        assertEquals(List.of("INVITED", "INVITED"),
                result.rows().stream().map(AthleteImportService.ImportRowStatus::status).toList());
        verify(notificationService, times(1)).sendToUser(anyString(), anyString(), anyString(), anyMap());
    }

    @Test
    void invalidEmail_isReportedWithoutLookup() {
        when(userRepository.findById(COACH_ID)).thenReturn(Optional.of(user(COACH_ID, UserRole.COACH)));

        AthleteImportService.ImportResult result = service.importFromCsv(csv("not-an-email\n"), COACH_ID);

        assertEquals(1, result.skipped());
        assertEquals("INVALID_EMAIL", result.rows().getFirst().status());
        assertTrue(result.inviteCodes().isEmpty());
        verify(userRepository, never()).findByEmail(anyString());
        verify(userRepository, never()).findIdsByEmailIn(any());
        verifyNoInteractions(coachInviteService);
    }

    @Test
    void oneCodePerGroup_sizedToTheRowsTargetingIt() {
        when(userRepository.findById(COACH_ID)).thenReturn(Optional.of(user(COACH_ID, UserRole.COACH)));
        when(userRepository.findIdsByEmailIn(any())).thenReturn(List.of());
        stubGroupAndCode("Elite", "g-elite", "ELITE234");

        AthleteImportService.ImportResult result = service.importFromCsv(
                csv("a@example.com,,,Elite\nb@example.com,,,Elite\n"), COACH_ID);

        verify(coachInviteService, times(1))
                .generateInviteCode(eq(COACH_ID), eq(List.of("g-elite")), eq(2), any(), isNull());
        assertEquals(1, result.inviteCodes().size());
    }

    @Test
    void emailSharedByTwoAccounts_failsLikeFindByEmail() {
        when(userRepository.findById(COACH_ID)).thenReturn(Optional.of(user(COACH_ID, UserRole.COACH)));
        when(userRepository.findIdsByEmailIn(List.of("twin@example.com"))).thenReturn(List.of(
                withEmail(user("twin-1", UserRole.ATHLETE), "twin@example.com"),
                withEmail(user("twin-2", UserRole.ATHLETE), "twin@example.com")));
        when(userRepository.findByEmail("twin@example.com"))
                .thenThrow(new org.springframework.dao.IncorrectResultSizeDataAccessException(1, 2));
        stubGroupAndCode("Imported", "g-imported", "ABCD2345");

        assertThrows(org.springframework.dao.IncorrectResultSizeDataAccessException.class,
                () -> service.importFromCsv(csv("twin@example.com\n"), COACH_ID));
    }

    @Test
    void nonCoach_isForbidden() {
        when(userRepository.findById("ath")).thenReturn(Optional.of(user("ath", UserRole.ATHLETE)));

        assertThrows(ForbiddenOperationException.class,
                () -> service.importFromCsv(csv("x@example.com\n"), "ath"));
    }
}
