package com.koval.trainingplannerbackend.notification;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ScheduledNotificationJobTest {

    private ScheduledWorkoutRepository workoutRepository;
    private UserRepository userRepository;
    private NotificationService notificationService;
    private ScheduledNotificationJob job;

    @BeforeEach
    void setUp() {
        workoutRepository = mock(ScheduledWorkoutRepository.class);
        userRepository = mock(UserRepository.class);
        notificationService = mock(NotificationService.class);
        job = new ScheduledNotificationJob(workoutRepository, userRepository, notificationService,
                mock(ScheduledJobLock.class));
        when(workoutRepository.findByScheduledDateAndStatus(any(), eq(ScheduleStatus.PENDING))).thenReturn(List.of());
    }

    @Test
    void candidateDates_singleDateWhenOnlyOneOffsetRangeIsAt7() {
        // 06:00 UTC: 07:00 in UTC+1 only (UTC-23 does not exist).
        assertThat(ScheduledNotificationJob.candidateDates(Instant.parse("2026-12-07T06:00:00Z")))
                .containsExactly(LocalDate.parse("2026-12-07"));
    }

    @Test
    void candidateDates_twoDatesAcrossTheDateLine() {
        // 17:00 UTC: 07:00 on Dec 8 in UTC+14 and 07:00 on Dec 7 in UTC-10.
        assertThat(ScheduledNotificationJob.candidateDates(Instant.parse("2026-12-07T17:00:00Z")))
                .containsExactly(LocalDate.parse("2026-12-07"), LocalDate.parse("2026-12-08"));
    }

    @Test
    void countDueNow_onlyAtTheLocalReminderHourAndForLocalToday() {
        List<ScheduledWorkout> workouts = List.of(workout("a", "2026-12-07"), workout("a", "2026-12-08"));
        ZoneId brussels = ZoneId.of("Europe/Brussels");

        assertThat(ScheduledNotificationJob.countDueNow(workouts, brussels, Instant.parse("2026-12-07T06:00:00Z")))
                .isEqualTo(1);
        assertThat(ScheduledNotificationJob.countDueNow(workouts, brussels, Instant.parse("2026-12-07T07:00:00Z")))
                .isZero();
        // Half-hour zone: 07:30 local in Kolkata at 02:00 UTC.
        assertThat(ScheduledNotificationJob.countDueNow(workouts, ZoneId.of("Asia/Kolkata"),
                Instant.parse("2026-12-07T02:00:00Z"))).isEqualTo(1);
    }

    @Test
    void sendReminders_usesEachAthletesZoneAndDefaultsToBrussels() {
        Instant now = Instant.parse("2026-12-07T06:00:00Z"); // 07:00 Brussels, 01:00 New York
        when(workoutRepository.findByScheduledDateAndStatus(LocalDate.parse("2026-12-07"), ScheduleStatus.PENDING))
                .thenReturn(List.of(workout("noZone", "2026-12-07"), workout("paris", "2026-12-07"),
                        workout("paris", "2026-12-07"), workout("newYork", "2026-12-07")));
        when(userRepository.findTimeZonesByIdIn(any())).thenReturn(List.of(
                user("noZone", null), user("paris", "Europe/Paris"), user("newYork", "America/New_York")));

        job.sendDailyWorkoutReminders(now);

        verify(notificationService).sendToUsers(eq(List.of("noZone")), anyString(),
                eq("You have 1 workout scheduled for today. Let's go!"), anyMap(), eq("workoutReminder"));
        verify(notificationService).sendToUsers(eq(List.of("paris")), anyString(),
                eq("You have 2 workouts scheduled for today. Let's go!"), anyMap(), eq("workoutReminder"));
        verify(notificationService, never()).sendToUsers(eq(List.of("newYork")), anyString(), anyString(),
                anyMap(), anyString());
    }

    @Test
    void sendReminders_newYorkAthleteRemindedAtTheirOwnMorning() {
        Instant now = Instant.parse("2026-12-07T12:00:00Z"); // 07:00 in New York (EST)
        when(workoutRepository.findByScheduledDateAndStatus(LocalDate.parse("2026-12-07"), ScheduleStatus.PENDING))
                .thenReturn(List.of(workout("newYork", "2026-12-07"), workout("noZone", "2026-12-07")));
        when(userRepository.findTimeZonesByIdIn(any())).thenReturn(List.of(
                user("newYork", "America/New_York"), user("noZone", null)));

        job.sendDailyWorkoutReminders(now);

        verify(notificationService).sendToUsers(eq(List.of("newYork")), anyString(), anyString(), anyMap(),
                eq("workoutReminder"));
        verify(notificationService, never()).sendToUsers(eq(List.of("noZone")), anyString(), anyString(),
                anyMap(), anyString());
    }

    @Test
    void sendReminders_athletesWithTheSameCountShareOneSend() {
        Instant now = Instant.parse("2026-12-07T06:00:00Z"); // 07:00 Brussels and Paris
        when(workoutRepository.findByScheduledDateAndStatus(LocalDate.parse("2026-12-07"), ScheduleStatus.PENDING))
                .thenReturn(List.of(workout("a", "2026-12-07"), workout("b", "2026-12-07"),
                        workout("c", "2026-12-07"), workout("c", "2026-12-07")));
        when(userRepository.findTimeZonesByIdIn(any())).thenReturn(List.of(
                user("a", null), user("b", "Europe/Paris"), user("c", "Europe/Paris")));

        job.sendDailyWorkoutReminders(now);

        verify(notificationService).sendToUsers(argThat(ids -> ids.size() == 2 && ids.containsAll(List.of("a", "b"))),
                eq("Workout Reminder"), eq("You have 1 workout scheduled for today. Let's go!"),
                eq(Map.of("type", "WORKOUT_REMINDER")), eq("workoutReminder"));
        verify(notificationService).sendToUsers(eq(List.of("c")), eq("Workout Reminder"),
                eq("You have 2 workouts scheduled for today. Let's go!"),
                eq(Map.of("type", "WORKOUT_REMINDER")), eq("workoutReminder"));
        verify(notificationService, times(2)).sendToUsers(anyList(), anyString(), anyString(), anyMap(), anyString());
    }

    @Test
    void userTimeZones_invalidOrMissingFallsBackToBrussels() {
        assertThat(UserTimeZones.resolve(null)).isEqualTo(UserTimeZones.DEFAULT_ZONE);
        assertThat(UserTimeZones.resolve("Not/AZone")).isEqualTo(UserTimeZones.DEFAULT_ZONE);
        assertThat(UserTimeZones.resolve("Asia/Tokyo")).isEqualTo(ZoneId.of("Asia/Tokyo"));
    }

    private static ScheduledWorkout workout(String athleteId, String date) {
        ScheduledWorkout w = new ScheduledWorkout();
        w.setAthleteId(athleteId);
        w.setScheduledDate(LocalDate.parse(date));
        w.setStatus(ScheduleStatus.PENDING);
        return w;
    }

    private static User user(String id, String timeZone) {
        User u = new User();
        u.setId(id);
        u.setTimeZone(timeZone);
        return u;
    }
}
