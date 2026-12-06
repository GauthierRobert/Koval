package com.koval.trainingplannerbackend.config.logging;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.spi.LoggingEvent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class GcpStructuredLogFormatterTest {

    private final ObjectMapper json = new ObjectMapper();
    private final LoggerContext context = new LoggerContext();

    @Test
    void format_writesCloudLoggingFields_andTraceFromMdc() throws Exception {
        GcpStructuredLogFormatter formatter =
                new GcpStructuredLogFormatter(new MockEnvironment().withProperty("GCP_PROJECT_ID", "koval-test"));
        LoggingEvent event = event(Level.WARN, "Slow request", null);
        event.setMDCPropertyMap(Map.of("traceId", "abc123", "requestId", "abc123", "userId", "u1"));

        String line = formatter.format(event);
        JsonNode node = json.readTree(line);

        assertThat(line).endsWith("\n");
        assertThat(node.get("severity").asText()).isEqualTo("WARNING");
        assertThat(node.get("message").asText()).isEqualTo("Slow request");
        assertThat(node.get("logging.googleapis.com/trace").asText()).isEqualTo("projects/koval-test/traces/abc123");
        assertThat(node.get("userId").asText()).isEqualTo("u1");
        assertThat(node.get("requestId").asText()).isEqualTo("abc123");
        assertThat(node.has("traceId")).isFalse();
        assertThat(node.has("stack_trace")).isFalse();
    }

    @Test
    void format_error_includesStackTrace() throws Exception {
        GcpStructuredLogFormatter formatter = new GcpStructuredLogFormatter(new MockEnvironment());
        LoggingEvent event = event(Level.ERROR, "Boom", new IllegalStateException("bad state"));
        event.setMDCPropertyMap(Map.of());

        JsonNode node = json.readTree(formatter.format(event));

        assertThat(node.get("severity").asText()).isEqualTo("ERROR");
        assertThat(node.get("stack_trace").asText()).contains("IllegalStateException: bad state");
        assertThat(node.has("logging.googleapis.com/trace")).isFalse();
    }

    @Test
    void severity_mapsLogbackLevels() {
        assertThat(GcpStructuredLogFormatter.severity(Level.DEBUG)).isEqualTo("DEBUG");
        assertThat(GcpStructuredLogFormatter.severity(Level.TRACE)).isEqualTo("DEBUG");
        assertThat(GcpStructuredLogFormatter.severity(Level.INFO)).isEqualTo("INFO");
        assertThat(GcpStructuredLogFormatter.severity(Level.ERROR)).isEqualTo("ERROR");
    }

    private LoggingEvent event(Level level, String message, Throwable throwable) {
        return new LoggingEvent("test", context.getLogger("com.koval.Test"), level, message, throwable, null);
    }
}
