package com.koval.trainingplannerbackend.config.startup;

import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Runs the {@link StartupTask}s off the startup path. On Cloud Run with scale to zero every cold
 * start is on a user's request: work done at startup (one round trip per index, collection scans for
 * backfills) delays that request or competes with it. Here the tasks start in a virtual thread a
 * few seconds after the application is ready; a task already completed (marker document in
 * {@code startup_tasks}) costs nothing but the single marker query, and a lease keeps two instances
 * starting together from running the same task. Disable with {@code app.startup-tasks.enabled=false};
 * {@code app.startup-tasks.async=false} runs them inline before the application reports ready (tests).
 */
@Component
@ConditionalOnProperty(name = "app.startup-tasks.enabled", havingValue = "true", matchIfMissing = true)
public class StartupTaskRunner {

    private static final Logger log = LoggerFactory.getLogger(StartupTaskRunner.class);
    static final String COLLECTION = "startup_tasks";
    private static final Duration LEASE = Duration.ofMinutes(10);

    private final List<StartupTask> tasks;
    private final MongoTemplate mongoTemplate;
    private final ScheduledJobLock jobLock;
    private final Duration delay;
    private final boolean async;

    public StartupTaskRunner(List<StartupTask> tasks, MongoTemplate mongoTemplate, ScheduledJobLock jobLock,
                             @Value("${app.startup-tasks.delay:PT3S}") Duration delay,
                             @Value("${app.startup-tasks.async:true}") boolean async) {
        this.tasks = tasks;
        this.mongoTemplate = mongoTemplate;
        this.jobLock = jobLock;
        this.delay = delay;
        this.async = async;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        if (tasks.isEmpty()) return;
        if (!async) {
            runPending();
            return;
        }
        Thread.ofVirtual().name("startup-tasks").start(() -> {
            try {
                Thread.sleep(delay);
                runPending();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (RuntimeException e) {
                log.warn("Startup tasks aborted: {}", e.getMessage());
            }
        });
    }

    /** Runs every task that has not completed yet. Package-private for tests. */
    void runPending() {
        Set<String> completed = completedIds();
        for (StartupTask task : tasks) {
            String id = task.id();
            if (completed.contains(id)) continue;
            jobLock.runExclusively("startup:" + id, LEASE, () -> runOne(task, id));
        }
    }

    private void runOne(StartupTask task, String id) {
        long start = System.nanoTime();
        try {
            if (task.run()) {
                mongoTemplate.save(new Document("_id", id).append("completedAt", new Date()), COLLECTION);
                log.info("Startup task {} completed in {} ms", id, (System.nanoTime() - start) / 1_000_000);
            } else {
                log.warn("Startup task {} did not complete; it will run again on the next start", id);
            }
        } catch (RuntimeException e) {
            log.warn("Startup task {} failed; it will run again on the next start: {}", id, e.getMessage());
        }
    }

    private Set<String> completedIds() {
        List<String> ids = tasks.stream().map(StartupTask::id).toList();
        Query query = new Query(Criteria.where("_id").in(ids));
        query.fields().include("_id");
        Set<String> done = new HashSet<>();
        for (Document doc : mongoTemplate.find(query, Document.class, COLLECTION)) {
            done.add(doc.getString("_id"));
        }
        return done;
    }
}
