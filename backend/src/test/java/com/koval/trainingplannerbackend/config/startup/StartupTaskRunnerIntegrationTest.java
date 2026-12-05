package com.koval.trainingplannerbackend.config.startup;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class StartupTaskRunnerIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private ScheduledJobLock jobLock;

    @Test
    void runPending_givenNewTask_runsItAndRecordsCompletion() {
        CountingTask task = new CountingTask("demo-v1", true);

        runner(task).runPending();

        assertThat(task.runs.get()).isEqualTo(1);
        assertThat(mongoTemplate.findById("demo-v1", Document.class, StartupTaskRunner.COLLECTION)).isNotNull();
    }

    @Test
    void runPending_givenCompletedTask_skipsIt() {
        mongoTemplate.save(new Document("_id", "demo-v1"), StartupTaskRunner.COLLECTION);
        CountingTask task = new CountingTask("demo-v1", true);

        runner(task).runPending();

        assertThat(task.runs.get()).isZero();
    }

    @Test
    void runPending_givenIncompleteTask_doesNotRecordIt() {
        CountingTask task = new CountingTask("demo-v1", false);

        runner(task).runPending();

        assertThat(task.runs.get()).isEqualTo(1);
        assertThat(mongoTemplate.findById("demo-v1", Document.class, StartupTaskRunner.COLLECTION)).isNull();
    }

    @Test
    void runPending_givenFailingTask_runsTheOthers() {
        StartupTask failing = new StartupTask() {
            @Override public String id() { return "boom-v1"; }
            @Override public boolean run() { throw new IllegalStateException("boom"); }
        };
        CountingTask next = new CountingTask("next-v1", true);

        runner(failing, next).runPending();

        assertThat(next.runs.get()).isEqualTo(1);
        assertThat(mongoTemplate.findById("boom-v1", Document.class, StartupTaskRunner.COLLECTION)).isNull();
    }

    private StartupTaskRunner runner(StartupTask... tasks) {
        return new StartupTaskRunner(List.of(tasks), mongoTemplate, jobLock, Duration.ZERO, false);
    }

    private static final class CountingTask implements StartupTask {
        private final String id;
        private final boolean completes;
        private final AtomicInteger runs = new AtomicInteger();

        CountingTask(String id, boolean completes) {
            this.id = id;
            this.completes = completes;
        }

        @Override
        public String id() {
            return id;
        }

        @Override
        public boolean run() {
            runs.incrementAndGet();
            return completes;
        }
    }
}
