package com.koval.trainingplannerbackend.config;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.koval.trainingplannerbackend.race.RaceNotFoundException;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.TypeMismatchException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.http.MockHttpInputMessage;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Client mistakes caught by the catch-all must keep their 4xx status instead of becoming 500s. */
class GlobalExceptionHandlerFrameworkErrorsTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
    private final MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/x");

    @Test
    void unknownUrl_is404() {
        ResponseEntity<ErrorResponse> response =
                handler.handleGeneral(new NoResourceFoundException(HttpMethod.GET, "/api/nope", "api/nope"), request);
        assertThat(response.getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void wrongMethod_is405WithAllowHeader() {
        ResponseEntity<ErrorResponse> response = handler.handleGeneral(
                new HttpRequestMethodNotSupportedException("DELETE", List.of("GET")), request);
        assertThat(response.getStatusCode().value()).isEqualTo(405);
        assertThat(response.getHeaders().getFirst(HttpHeaders.ALLOW)).contains("GET");
    }

    @Test
    void missingParameter_is400() {
        ResponseEntity<ErrorResponse> response = handler.handleGeneral(
                new MissingServletRequestParameterException("from", "LocalDate"), request);
        assertThat(response.getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void malformedBodyOrParameter_is400() {
        assertThat(handler.handleUnreadableRequest(new HttpMessageNotReadableException("bad json",
                new MockHttpInputMessage(new byte[0])), request).getStatusCode().value()).isEqualTo(400);
        assertThat(handler.handleUnreadableRequest(new TypeMismatchException("bad-date", java.time.LocalDate.class),
                request).getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void unknownRace_is404() {
        ResponseEntity<ErrorResponse> response = handler.handleRaceNotFound(new RaceNotFoundException("Race not found"), request);
        assertThat(response.getStatusCode().value()).isEqualTo(404);
        assertThat(response.getBody().code()).isEqualTo("RESOURCE_NOT_FOUND");
    }

    @Test
    void otherExceptions_stay500() {
        assertThat(handler.handleGeneral(new RuntimeException("boom"), request).getStatusCode().value()).isEqualTo(500);
    }

    @Test
    void requestText_isLoggedOnOneLine() {
        Logger logger = (Logger) LoggerFactory.getLogger(GlobalExceptionHandler.class);
        Level before = logger.getLevel();
        ListAppender<ILoggingEvent> entries = new ListAppender<>();
        entries.start();
        logger.setLevel(Level.DEBUG);
        logger.addAppender(entries);
        try {
            handler.handleUnreadableRequest(new HttpMessageNotReadableException("bad\r\nERROR forged",
                    new MockHttpInputMessage(new byte[0])), request);
        } finally {
            logger.detachAppender(entries);
            logger.setLevel(before);
        }
        assertThat(entries.list).singleElement()
                .satisfies(e -> assertThat(e.getFormattedMessage()).contains("ERROR forged").doesNotContain("\n", "\r"));
    }
}
