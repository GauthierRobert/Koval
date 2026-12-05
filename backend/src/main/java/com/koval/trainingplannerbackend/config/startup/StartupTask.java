package com.koval.trainingplannerbackend.config.startup;

/**
 * Idempotent maintenance work (index creation, data backfills, migrations) that must not delay
 * startup or the first request. {@link StartupTaskRunner} runs every task in the background once the
 * application is ready, on one instance at a time, and records completion so later starts skip it.
 */
public interface StartupTask {

    /**
     * Stable identifier of this version of the task. A completed id is never run again: bump it
     * (or derive it from the work to do, like a fingerprint) to run the task again.
     */
    String id();

    /**
     * Does the work.
     *
     * @return {@code true} when the work is complete; {@code false} to retry on the next start
     */
    boolean run();
}
