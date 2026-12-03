package com.koval.trainingplannerbackend.config;

import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import java.lang.management.ManagementFactory;
import java.time.Duration;
import java.util.Date;
import java.util.UUID;

/**
 * Cluster-wide "run once" guard for {@code @Scheduled} jobs. Every Cloud Run instance runs the same
 * schedules; without a lock a daily job (push reminders, cleanups) fires once per instance.
 *
 * <p>Implemented as a lease document per job in {@code scheduler_locks}: an instance takes the lease
 * with an atomic upsert that only matches an expired lease. The lease is kept until it expires (not
 * released when the job ends), so a second instance whose clock or trigger is slightly late cannot
 * run the same occurrence again. Pick a lease shorter than the schedule interval and longer than
 * the job's run time and the expected clock skew.
 */
@Component
public class ScheduledJobLock {

    private static final Logger log = LoggerFactory.getLogger(ScheduledJobLock.class);
    static final String COLLECTION = "scheduler_locks";

    private final MongoTemplate mongoTemplate;
    private final String instanceId =
            ManagementFactory.getRuntimeMXBean().getName() + "/" + UUID.randomUUID();

    public ScheduledJobLock(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    /** Run {@code job} only if this instance wins the lease for {@code jobName}. */
    public void runExclusively(String jobName, Duration lease, Runnable job) {
        if (!tryAcquire(jobName, lease)) {
            log.debug("Skipping scheduled job {}: another instance holds the lease", jobName);
            return;
        }
        job.run();
    }

    boolean tryAcquire(String jobName, Duration lease) {
        Date now = new Date();
        Query expired = new Query(Criteria.where("_id").is(jobName).and("lockedUntil").lte(now));
        Update take = new Update()
                .set("lockedUntil", new Date(now.getTime() + lease.toMillis()))
                .set("lockedAt", now)
                .set("lockedBy", instanceId);
        try {
            Document taken = mongoTemplate.findAndModify(expired, take,
                    FindAndModifyOptions.options().upsert(true).returnNew(true), Document.class, COLLECTION);
            return taken != null && instanceId.equals(taken.getString("lockedBy"));
        } catch (DuplicateKeyException e) {
            // The lease document exists and is not expired: the upsert tried to insert a duplicate _id.
            return false;
        }
    }
}
