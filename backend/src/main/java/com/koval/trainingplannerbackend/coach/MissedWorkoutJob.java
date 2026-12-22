package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import com.koval.trainingplannerbackend.notification.UserTimeZones;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Nightly job that turns overdue PENDING scheduled workouts into {@link ScheduleStatus#MISSED}.
 *
 * <p>A workout is overdue when its date is before yesterday in the athlete's own time zone
 * ({@link User#getTimeZone()}, falling back to {@link UserTimeZones#DEFAULT_ZONE}). The one-day
 * grace lets an athlete who trains late in the evening, or uploads the session the next morning,
 * still find it PENDING. A late completion or session link turns a MISSED workout into COMPLETED
 * anyway.
 *
 * <p>Batching: workouts dated before yesterday in the earliest possible offset are overdue for
 * everyone and are updated in one query. Only the one or two borderline days left need the
 * athletes' zones: their athletes are loaded in one projected query and updated in one query per
 * distinct local cutoff date (at most three).
 */
@Component
public class MissedWorkoutJob {

    private static final Logger log = LoggerFactory.getLogger(MissedWorkoutJob.class);
    static final String JOB_NAME = "mark-missed-workouts";

    private final MongoTemplate mongoTemplate;
    private final ScheduledJobLock jobLock;

    public MissedWorkoutJob(MongoTemplate mongoTemplate, ScheduledJobLock jobLock) {
        this.mongoTemplate = mongoTemplate;
        this.jobLock = jobLock;
    }

    @Scheduled(cron = "${schedule.missed.cron:0 5 2 * * *}")
    public void run() {
        // Every instance fires the cron: only one runs the (idempotent) update.
        jobLock.runExclusively(JOB_NAME, Duration.ofHours(1), () -> markOverdueAsMissed(Instant.now()));
    }

    /**
     * Marks every PENDING workout dated before the day before the athlete's local date at
     * {@code now} as MISSED.
     *
     * @return the number of workouts updated
     */
    public long markOverdueAsMissed(Instant now) {
        // No time zone is behind UTC-18 or ahead of UTC+18.
        LocalDate globalCutoff = now.atOffset(ZoneOffset.MIN).toLocalDate().minusDays(1);
        LocalDate latestCutoff = now.atOffset(ZoneOffset.MAX).toLocalDate().minusDays(1);

        long updated = markMissed(pending().and("scheduledDate").lt(globalCutoff));

        Criteria borderline = pending().and("scheduledDate").gte(globalCutoff).lt(latestCutoff);
        List<String> athleteIds = mongoTemplate.findDistinct(new Query(borderline), "athleteId",
                ScheduledWorkout.class, String.class);
        if (!athleteIds.isEmpty()) {
            Map<String, String> zones = timeZonesOf(athleteIds);
            Map<LocalDate, List<String>> byCutoff = athleteIds.stream().collect(Collectors.groupingBy(
                    id -> cutoff(now, zones.get(id))));
            for (Map.Entry<LocalDate, List<String>> group : byCutoff.entrySet()) {
                if (!group.getKey().isAfter(globalCutoff)) continue;
                updated += markMissed(pending().and("athleteId").in(group.getValue())
                        .and("scheduledDate").gte(globalCutoff).lt(group.getKey()));
            }
        }
        log.info("MissedWorkoutJob: marked {} scheduled workouts as MISSED", updated);
        return updated;
    }

    /** A PENDING workout dated before this day is overdue for an athlete living in {@code timeZone}. */
    static LocalDate cutoff(Instant now, String timeZone) {
        return now.atZone(UserTimeZones.resolve(timeZone)).toLocalDate().minusDays(1);
    }

    private static Criteria pending() {
        return Criteria.where("status").is(ScheduleStatus.PENDING);
    }

    private long markMissed(Criteria criteria) {
        return mongoTemplate.updateMulti(new Query(criteria),
                new Update().set("status", ScheduleStatus.MISSED), ScheduledWorkout.class).getModifiedCount();
    }

    /** Stored time zone per user id (users without one are absent). */
    private Map<String, String> timeZonesOf(List<String> userIds) {
        Query query = new Query(Criteria.where("_id").in(userIds).and("timeZone").ne(null));
        query.fields().include("timeZone");
        Map<String, String> zones = new HashMap<>();
        mongoTemplate.find(query, User.class).forEach(u -> zones.put(u.getId(), u.getTimeZone()));
        return zones;
    }
}
