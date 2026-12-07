package com.koval.trainingplannerbackend.mcp;

import org.slf4j.MDC;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Supplier;

/**
 * Runs independent blocking reads of one tool call concurrently, one virtual thread each.
 *
 * <p>Each task sees the caller's {@link SecurityContext} and logging MDC, as it would on the
 * calling thread. {@link #join(Future)} rethrows a task's own exception unchanged, so callers keep
 * the error they would get from a sequential run. Closing waits for every forked task.
 */
final class ParallelReads implements AutoCloseable {

    private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
    private final SecurityContext securityContext = SecurityContextHolder.getContext();
    private final Map<String, String> mdc = MDC.getCopyOfContextMap();

    <T> Future<T> fork(Supplier<T> task) {
        return executor.submit(() -> {
            SecurityContextHolder.setContext(securityContext);
            if (mdc != null) MDC.setContextMap(mdc);
            try {
                return task.get();
            } finally {
                SecurityContextHolder.clearContext();
                MDC.clear();
            }
        });
    }

    /** The task's result; its exception (runtime or error) is rethrown as is. */
    static <T> T join(Future<T> future) {
        try {
            return future.get();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for a read", e);
        } catch (ExecutionException e) {
            Throwable cause = e.getCause();
            if (cause instanceof RuntimeException re) throw re;
            if (cause instanceof Error err) throw err;
            throw new IllegalStateException(cause);
        }
    }

    @Override
    public void close() {
        executor.close();
    }
}
