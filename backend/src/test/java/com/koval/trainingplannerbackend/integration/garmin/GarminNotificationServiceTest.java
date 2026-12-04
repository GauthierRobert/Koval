package com.koval.trainingplannerbackend.integration.garmin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class GarminNotificationServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private GarminActivitySyncService syncService;
    private UserRepository userRepository;
    private GarminNotificationService service;
    private User user;

    @BeforeEach
    void setUp() {
        syncService = mock(GarminActivitySyncService.class);
        userRepository = mock(UserRepository.class);
        service = new GarminNotificationService(syncService, userRepository, objectMapper);
        user = new User();
        user.setId("u1");
        user.setGarminUserId("g-1");
        user.setGarminRefreshToken("rt");
        user.setGarminAutoPushWorkouts(true);
        when(userRepository.findByGarminUserId("g-1")).thenReturn(Optional.of(user));
        when(userRepository.findByGarminUserId("unknown")).thenReturn(Optional.empty());
    }

    @Test
    void routesActivitiesAndFilesToTheMatchingUser() throws Exception {
        service.handle(objectMapper.readTree("""
                {"activities":[{"userId":"g-1","activityId":11,"activityType":"CYCLING"},
                               {"userId":"unknown","activityId":12}],
                 "activityFiles":[{"userId":"g-1","activityId":11,"fileType":"FIT",
                                   "callbackURL":"https://apis.garmin.com/wellness-api/rest/activityFile?id=1"}]}
                """));

        verify(syncService).importActivitySummary(any(User.class), argThat(m -> "11".equals(String.valueOf(m.get("activityId")))));
        verify(syncService, never()).importActivitySummary(any(User.class), argThat(m -> "12".equals(String.valueOf(m.get("activityId")))));
        verify(syncService).importActivityFile(any(User.class), anyMap());
    }

    @Test
    void oneFailingEntry_doesNotStopTheOthers() throws Exception {
        doThrow(new RuntimeException("boom")).when(syncService)
                .importActivitySummary(any(User.class), argThat(m -> "1".equals(String.valueOf(m.get("activityId")))));

        service.handle(objectMapper.readTree("""
                {"activities":[{"userId":"g-1","activityId":1},{"userId":"g-1","activityId":2}]}
                """));

        verify(syncService).importActivitySummary(any(User.class), argThat(m -> "2".equals(String.valueOf(m.get("activityId")))));
    }

    @Test
    void deregistration_clearsGarminLink() throws Exception {
        service.handle(objectMapper.readTree("{\"deregistrations\":[{\"userId\":\"g-1\"}]}"));

        verify(userRepository).save(user);
        assertThat(user.getGarminUserId()).isNull();
        assertThat(user.getGarminRefreshToken()).isNull();
        assertThat(user.getGarminAutoPushWorkouts()).isFalse();
    }

    @Test
    void permissionChangeWithoutWorkoutImport_disablesAutoPush() throws Exception {
        service.handle(objectMapper.readTree("""
                {"userPermissionsChange":[{"userId":"g-1","permissions":["ACTIVITY_EXPORT"]}]}
                """));

        assertThat(user.getGarminAutoPushWorkouts()).isFalse();
        verify(userRepository).save(user);
    }

    @Test
    void permissionChangeKeepingWorkoutImport_keepsAutoPush() throws Exception {
        service.handle(objectMapper.readTree("""
                {"userPermissionsChange":[{"userId":"g-1","permissions":["ACTIVITY_EXPORT","WORKOUT_IMPORT"]}]}
                """));

        assertThat(user.getGarminAutoPushWorkouts()).isTrue();
        verify(userRepository, never()).save(any());
    }

    @Test
    void unknownFeedsAndMalformedEntries_areIgnored() throws Exception {
        service.handle(objectMapper.readTree("{\"dailies\":[{\"userId\":\"g-1\"}],\"activities\":[{\"activityId\":1}]}"));

        verify(syncService, never()).importActivitySummary(any(), any(Map.class));
    }
}
