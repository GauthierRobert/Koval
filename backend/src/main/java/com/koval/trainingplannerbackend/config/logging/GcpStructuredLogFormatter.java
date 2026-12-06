package com.koval.trainingplannerbackend.config.logging;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.classic.spi.ThrowableProxyUtil;
import org.springframework.boot.json.JsonWriter;
import org.springframework.boot.logging.structured.StructuredLogFormatter;
import org.springframework.core.env.Environment;

import java.time.Instant;
import java.util.Map;

/**
 * One JSON object per line in the shape Cloud Logging parses from Cloud Run stdout
 * (<a href="https://cloud.google.com/logging/docs/structured-logging">structured logging</a>):
 * {@code severity}, {@code message}, {@code time}, {@code logging.googleapis.com/trace} (from the
 * {@code traceId} MDC entry, so request logs and app logs are grouped), {@code stack_trace} for
 * Error Reporting, and every other MDC entry ({@code requestId}, {@code userId}, ...) as a field.
 *
 * <p>Selected with {@code logging.structured.format.console} = this class name (prod profile).
 * Spring Boot instantiates it by reflection: the constructor is registered in
 * {@code NativeImageHints}.
 */
public class GcpStructuredLogFormatter implements StructuredLogFormatter<ILoggingEvent> {

    private final JsonWriter<ILoggingEvent> writer;

    public GcpStructuredLogFormatter(Environment environment) {
        String projectId = firstNonBlank(environment.getProperty("GOOGLE_CLOUD_PROJECT"),
                environment.getProperty("GCP_PROJECT_ID"));
        this.writer = JsonWriter.<ILoggingEvent>of(members -> {
            members.add("severity", event -> severity(event.getLevel()));
            members.add("message", ILoggingEvent::getFormattedMessage);
            members.add("time", event -> Instant.ofEpochMilli(event.getTimeStamp()).toString());
            members.add("logger", ILoggingEvent::getLoggerName);
            members.add("thread", ILoggingEvent::getThreadName);
            members.add("logging.googleapis.com/trace", event -> trace(projectId, event.getMDCPropertyMap()))
                    .whenNotNull();
            members.addMapEntries(event -> withoutTraceId(event.getMDCPropertyMap()));
            members.add("stack_trace", ILoggingEvent::getThrowableProxy)
                    .whenNotNull()
                    .as(GcpStructuredLogFormatter::stackTrace);
        }).withNewLineAtEnd();
    }

    @Override
    public String format(ILoggingEvent event) {
        return writer.writeToString(event);
    }

    static String severity(Level level) {
        if (level == null) return "DEFAULT";
        return switch (level.toInt()) {
            case Level.ERROR_INT -> "ERROR";
            case Level.WARN_INT -> "WARNING";
            case Level.INFO_INT -> "INFO";
            default -> "DEBUG";
        };
    }

    private static String trace(String projectId, Map<String, String> mdc) {
        String traceId = mdc == null ? null : mdc.get(RequestContextMdcFilter.TRACE_ID);
        if (traceId == null || traceId.isBlank()) return null;
        return projectId == null ? traceId : "projects/" + projectId + "/traces/" + traceId;
    }

    private static Map<String, String> withoutTraceId(Map<String, String> mdc) {
        if (mdc == null || mdc.isEmpty()) return Map.of();
        if (!mdc.containsKey(RequestContextMdcFilter.TRACE_ID)) return mdc;
        Map<String, String> copy = new java.util.LinkedHashMap<>(mdc);
        copy.remove(RequestContextMdcFilter.TRACE_ID);
        return copy;
    }

    private static String stackTrace(IThrowableProxy proxy) {
        return ThrowableProxyUtil.asString(proxy);
    }

    private static String firstNonBlank(String a, String b) {
        if (a != null && !a.isBlank()) return a;
        if (b != null && !b.isBlank()) return b;
        return null;
    }
}
