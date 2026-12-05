package com.koval.trainingplannerbackend.config.startup;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.context.metrics.buffering.BufferingApplicationStartup;
import org.springframework.boot.context.metrics.buffering.StartupTimeline;
import org.springframework.context.event.EventListener;
import org.springframework.core.metrics.StartupStep;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Logs the slowest startup steps (bean instantiations, mostly) once the application is ready, from
 * the timeline buffered by {@link BufferingApplicationStartup} (set in the main class). Turn it on
 * with {@code STARTUP_REPORT_ENABLED=true} to see what a Cloud Run cold start spends its time on;
 * it works in the native image, where the actuator {@code startup} endpoint is not exposed.
 */
@Component
public class StartupReport {

    private static final Logger log = LoggerFactory.getLogger(StartupReport.class);
    private static final int TOP = 15;

    private final boolean enabled;

    public StartupReport(@Value("${app.startup-report.enabled:false}") boolean enabled) {
        this.enabled = enabled;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady(ApplicationReadyEvent event) {
        if (!enabled || !(event.getApplicationContext().getApplicationStartup()
                instanceof BufferingApplicationStartup startup)) {
            return;
        }
        List<StartupTimeline.TimelineEvent> events = startup.getBufferedTimeline().getEvents();
        Map<Long, Duration> childTime = new HashMap<>();
        for (StartupTimeline.TimelineEvent e : events) {
            Long parent = e.getStartupStep().getParentId();
            if (parent != null) childTime.merge(parent, e.getDuration(), Duration::plus);
        }
        String slowest = events.stream()
                .map(e -> new Step(label(e.getStartupStep()),
                        e.getDuration().minus(childTime.getOrDefault(e.getStartupStep().getId(), Duration.ZERO))))
                .sorted(Comparator.comparing(Step::self).reversed())
                .limit(TOP)
                .map(s -> s.self().toMillis() + " ms " + s.label())
                .collect(Collectors.joining("\n  "));
        log.info("Ready in {} ms. Slowest startup steps (self time):\n  {}",
                event.getTimeTaken().toMillis(), slowest);
    }

    private static String label(StartupStep step) {
        for (StartupStep.Tag tag : step.getTags()) {
            if ("beanName".equals(tag.getKey())) return step.getName() + " " + tag.getValue();
        }
        return step.getName();
    }

    private record Step(String label, Duration self) {}
}
