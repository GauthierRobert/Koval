package com.koval.trainingplannerbackend.club.activity;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.ClubUserDirectory;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.notification.NotificationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ClubActivityServiceTest {

    private ClubActivityRepository activityRepository;
    private NotificationService notificationService;
    private ClubActivityService service;

    @BeforeEach
    void setUp() {
        activityRepository = mock(ClubActivityRepository.class);
        ClubMembershipRepository membershipRepository = mock(ClubMembershipRepository.class);
        UserService userService = mock(UserService.class);
        notificationService = mock(NotificationService.class);
        service = new ClubActivityService(activityRepository, membershipRepository, userService,
                mock(ClubUserDirectory.class), notificationService, mock(ClubAuthorizationService.class));
        when(membershipRepository.findByClubIdAndStatus("club", ClubMemberStatus.ACTIVE))
                .thenReturn(List.of(member("actor"), member("m1"), member("m2"), member("m3")));
        when(userService.findById(anyString())).thenReturn(Optional.empty());
    }

    @Test
    void recordActivity_savesFeedEntryWithoutPush() {
        service.recordActivity("club", ClubActivityType.SESSION_CREATED, "actor", "s1", "Ride");

        ArgumentCaptor<ClubActivity> saved = ArgumentCaptor.forClass(ClubActivity.class);
        verify(activityRepository).save(saved.capture());
        assertThat(saved.getValue().getType()).isEqualTo(ClubActivityType.SESSION_CREATED);
        assertThat(saved.getValue().getTargetId()).isEqualTo("s1");
        assertThat(saved.getValue().getTargetTitle()).isEqualTo("Ride");
        verify(notificationService, never()).sendToUsers(anyList(), anyString(), anyString(), anyMap());
    }

    @Test
    void emitActivity_pushesToMembersExceptActor() {
        service.emitActivity("club", ClubActivityType.RECURRING_SERIES_CANCELLED, "actor", "t1", "Series");

        verify(activityRepository).save(any(ClubActivity.class));
        verify(notificationService).sendToUsers(eq(List.of("m1", "m2", "m3")), eq("Recurring Series Cancelled"),
                anyString(), eq(Map.of("type", "RECURRING_SERIES_CANCELLED", "clubId", "club", "templateId", "t1")));
    }

    @Test
    void emitActivity_skipsMembersNotifiedElsewhere() {
        service.emitActivity("club", ClubActivityType.SESSION_CANCELLED, "actor", "s1", "Ride", List.of("m1", "m3"));

        verify(activityRepository).save(any(ClubActivity.class));
        verify(notificationService).sendToUsers(eq(List.of("m2")), eq("Session Cancelled"), anyString(), anyMap());
    }

    @Test
    void emitActivity_noPushWhenEveryoneNotifiedElsewhere() {
        service.emitActivity("club", ClubActivityType.SESSION_CANCELLED, "actor", "s1", "Ride",
                List.of("m1", "m2", "m3"));

        verify(activityRepository).save(any(ClubActivity.class));
        verify(notificationService, never()).sendToUsers(anyList(), anyString(), anyString(), anyMap());
    }

    private static ClubMembership member(String userId) {
        ClubMembership m = new ClubMembership();
        m.setClubId("club");
        m.setUserId(userId);
        m.setStatus(ClubMemberStatus.ACTIVE);
        return m;
    }
}
