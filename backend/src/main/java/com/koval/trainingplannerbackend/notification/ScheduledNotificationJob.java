package com.koval.trainingplannerbackend.notification;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.ScheduleStatus;
import com.koval.trainingplannerbackend.coach.ScheduledWorkout;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Sends "You have workouts today" reminders to athletes with pending scheduled workouts, at 07:00 in
 * each athlete's own time zone ({@link User#getTimeZone()}, Europe/Brussels when unknown).
 *
 * <p>Runs at the top of every hour; each run only reminds the athletes for whom it is now the 07:00
 * hour locally, about their workouts dated "today" locally. One instance sends per run
 * ({@link ScheduledJobLock}).
 */
@Component
public class ScheduledNotificationJob {

    private static final Logger log = LoggerFactory.getLogger(ScheduledNotificationJob.class);

    static final int REMINDER_HOUR = 7;
    /** Shorter than the hourly schedule, longer than a run plus clock skew between instances. */
    private static final Duration LEASE = Duration.ofMinutes(50);
    /** Every UTC offset in use lies between UTC-12 and UTC+14. */
    private static final int MIN_OFFSET_HOURS = -12;
    private static final int MAX_OFFSET_HOURS = 14;

    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final ScheduledJobLock jobLock;

    public ScheduledNotificationJob(ScheduledWorkoutRepository scheduledWorkoutRepository,
                                    UserRepository userRepository,
                                    NotificationService notificationService,
                                    ScheduledJobLock jobLock) {
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.jobLock = jobLock;
    }

    @Scheduled(cron = "0 0 * * * *")
    public void runWorkoutReminders() {
        // Every Cloud Run instance fires this cron; only one may send, or athletes get duplicates.
        jobLock.runExclusively("daily-workout-reminders", LEASE,
                () -> sendDailyWorkoutReminders(Instant.now()));
    }

    void sendDailyWorkoutReminders(Instant now) {
        List<ScheduledWorkout> pending = candidateDates(now).stream()
                .flatMap(date -> scheduledWorkoutRepository
                        .findByScheduledDateAndStatus(date, ScheduleStatus.PENDING).stream())
                .toList();
        if (pending.isEmpty()) {
            log.debug("No pending workouts at the local reminder hour — no reminders sent");
            return;
        }

        Map<String, List<ScheduledWorkout>> byAthlete = pending.stream()
                .collect(Collectors.groupingBy(ScheduledWorkout::getAthleteId));
        // Only the time zone is read: projected lookup instead of whole user documents.
        Map<String, User> users = userRepository.findTimeZonesByIdIn(byAthlete.keySet()).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));

        // Athletes with the same workout count get the same message: one send per distinct count
        // (the per-user preference check, in-app notification and push are unchanged).
        Map<Long, List<String>> athletesByCount = new LinkedHashMap<>();
        for (var entry : byAthlete.entrySet()) {
            User user = users.get(entry.getKey());
            if (user == null) continue;
            long count = countDueNow(entry.getValue(), UserTimeZones.resolve(user.getTimeZone()), now);
            if (count == 0) continue;
            athletesByCount.computeIfAbsent(count, c -> new ArrayList<>()).add(user.getId());
        }

        int reminded = 0;
        for (var entry : athletesByCount.entrySet()) {
            long count = entry.getKey();
            notificationService.sendToUsers(
                    entry.getValue(),
                    "Workout Reminder",
                    count == 1
                            ? "You have 1 workout scheduled for today. Let's go!"
                            : "You have " + count + " workouts scheduled for today. Let's go!",
                    Map.of("type", "WORKOUT_REMINDER"),
                    "workoutReminder");
            reminded += entry.getValue().size();
        }
        if (reminded > 0) {
            log.info("Sent workout reminders to {} athletes", reminded);
        }
    }

    /**
     * Workouts to remind about now for an athlete living in {@code zone}: none unless it is the
     * reminder hour there, otherwise those dated today in that zone.
     */
    static long countDueNow(List<ScheduledWorkout> workouts, ZoneId zone, Instant now) {
        ZonedDateTime local = now.atZone(zone);
        if (local.getHour() != REMINDER_HOUR) return 0;
        LocalDate today = local.toLocalDate();
        return workouts.stream().filter(w -> today.equals(w.getScheduledDate())).count();
    }

    /**
     * The local dates on which it is currently the reminder hour somewhere in the world (one or two
     * dates). Whole-hour offsets are enough: a half-hour zone at 07:xx shares its date with the
     * whole-hour zone next to it.
     */
    static Set<LocalDate> candidateDates(Instant now) {
        Set<LocalDate> dates = new TreeSet<>();
        for (int offset = MIN_OFFSET_HOURS; offset <= MAX_OFFSET_HOURS; offset++) {
            ZonedDateTime local = now.atZone(ZoneOffset.ofHours(offset));
            if (local.getHour() == REMINDER_HOUR) {
                dates.add(local.toLocalDate());
            }
        }
        return dates;
    }
}
