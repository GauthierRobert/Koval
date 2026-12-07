package com.koval.trainingplannerbackend;

import org.springframework.aop.interceptor.SimpleAsyncUncaughtExceptionHandler;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Role;
import org.springframework.scheduling.annotation.AsyncAnnotationBeanPostProcessor;
import org.springframework.scheduling.annotation.AsyncConfigurer;
import org.springframework.scheduling.config.TaskManagementConfigUtils;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.core.task.SimpleAsyncTaskExecutor;

import java.util.concurrent.Executor;
import java.util.concurrent.ThreadPoolExecutor;

/**
 * Bounded executor for {@code @Async} methods (audit log, notifications, integration push).
 * Spring's default {@code SimpleAsyncTaskExecutor} spawns an unbounded number of threads,
 * which under load drives heap pressure. CallerRunsPolicy applies backpressure at the
 * call site if the queue saturates.
 */
@Configuration
public class AsyncConfig implements AsyncConfigurer {

    private static final String APP_PACKAGE = "com.koval.trainingplannerbackend.";

    /**
     * Enables {@code @Async} as {@code @EnableAsync} would, with this class's executor and handler,
     * except that only this application's classes are checked for {@code @Async}:
     * {@code @EnableAsync} inspects every method of every bean the context creates, framework beans
     * included, which costs each cold start.
     */
    @Bean(name = TaskManagementConfigUtils.ASYNC_ANNOTATION_PROCESSOR_BEAN_NAME)
    @Role(BeanDefinition.ROLE_INFRASTRUCTURE)
    static AsyncAnnotationBeanPostProcessor asyncAnnotationProcessor(ObjectProvider<AsyncConfigurer> configurer) {
        AsyncAnnotationBeanPostProcessor processor = new AppAsyncAnnotationBeanPostProcessor();
        processor.configure(() -> configurer.getObject().getAsyncExecutor(),
                () -> configurer.getObject().getAsyncUncaughtExceptionHandler());
        return processor;
    }

    static class AppAsyncAnnotationBeanPostProcessor extends AsyncAnnotationBeanPostProcessor {
        @Override
        protected boolean isEligible(Class<?> targetClass) {
            return targetClass.getName().startsWith(APP_PACKAGE) && super.isEligible(targetClass);
        }
    }

    @Value("${async.executor.core-size:8}")
    private int coreSize;

    @Value("${async.executor.max-size:32}")
    private int maxSize;

    /** Small queue: the pool only grows past core size once the queue is full. */
    @Value("${async.executor.queue-capacity:50}")
    private int queueCapacity;

    @Value("${async.executor.keep-alive-seconds:60}")
    private int keepAliveSeconds;

    @Override
    @Bean(name = "taskExecutor")
    public Executor getAsyncExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(coreSize);
        executor.setMaxPoolSize(maxSize);
        executor.setQueueCapacity(queueCapacity);
        executor.setKeepAliveSeconds(keepAliveSeconds);
        executor.setThreadNamePrefix("async-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.CallerRunsPolicy());
        executor.setWaitForTasksToCompleteOnShutdown(true);
        executor.setAwaitTerminationSeconds(30);
        executor.initialize();
        return executor;
    }

    @Override
    public org.springframework.aop.interceptor.AsyncUncaughtExceptionHandler getAsyncUncaughtExceptionHandler() {
        return new SimpleAsyncUncaughtExceptionHandler();
    }

    /**
     * Dedicated executor for SSE fan-out so a slow consumer can't starve other
     * {@code @Async} work, and one club's broadcast can't block another's. Sends are blocking
     * socket writes, so each runs on its own virtual thread; per-send timeouts cap the worst case.
     * Shutdown waits up to 15 s for sends in flight.
     */
    @Bean(name = "sseExecutor")
    public Executor sseExecutor() {
        SimpleAsyncTaskExecutor executor = new SimpleAsyncTaskExecutor("sse-");
        executor.setVirtualThreads(true);
        executor.setTaskTerminationTimeout(15_000);
        return executor;
    }
}
