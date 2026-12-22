package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.race.RaceNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.apache.catalina.connector.ClientAbortException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.TypeMismatchException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;

import java.io.IOException;
import java.util.stream.Collectors;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(ResourceNotFoundException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(ErrorResponse.of(404, "Not Found", ex.getCode(), ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(RaceNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleRaceNotFound(RaceNotFoundException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(ErrorResponse.of(404, "Not Found", "RESOURCE_NOT_FOUND", ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(ForbiddenOperationException.class)
    public ResponseEntity<ErrorResponse> handleForbiddenOperation(ForbiddenOperationException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ErrorResponse.of(403, "Forbidden", ex.getCode(), ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(ValidationException.class)
    public ResponseEntity<ErrorResponse> handleValidationException(ValidationException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of(400, "Bad Request", ex.getCode(), ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(RateLimitException.class)
    public ResponseEntity<ErrorResponse> handleRateLimit(RateLimitException ex, HttpServletRequest request) {
        ResponseEntity.BodyBuilder response = ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS);
        Long retryAfterSeconds = ex.getRetryAfterSeconds();
        if (retryAfterSeconds != null) {
            response.header(HttpHeaders.RETRY_AFTER, String.valueOf(retryAfterSeconds));
        }
        return response.body(ErrorResponse.of(429, "Too Many Requests", ex.getCode(), ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> handleForbidden(AccessDeniedException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ErrorResponse.of(403, "Forbidden", "ACCESS_DENIED", "Access denied", request.getRequestURI()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleBadRequest(IllegalArgumentException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of(400, "Bad Request", "BAD_REQUEST", clientSafeMessage(ex), request.getRequestURI()));
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ErrorResponse> handleIllegalState(IllegalStateException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of(400, "Bad Request", "INVALID_STATE", clientSafeMessage(ex), request.getRequestURI()));
    }

    /**
     * IllegalArgument/IllegalState are thrown both by our services (with user-facing messages) and by
     * the JDK and libraries (whose messages can expose internals). Only pass the message through when
     * the exception originated in Koval code.
     */
    static String clientSafeMessage(RuntimeException ex) {
        StackTraceElement[] trace = ex.getStackTrace();
        boolean ours = trace.length > 0 && trace[0].getClassName().startsWith("com.koval.");
        if (ours && ex.getMessage() != null) {
            return ex.getMessage();
        }
        log.warn("Rejected request with library exception: {}", ex.toString());
        return "The request could not be processed.";
    }

    @ExceptionHandler(ExternalServiceException.class)
    public ResponseEntity<ErrorResponse> handleExternalService(ExternalServiceException ex, HttpServletRequest request) {
        log.warn("External service failure: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(ErrorResponse.of(502, "Bad Gateway", ex.getCode(), ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidation(MethodArgumentNotValidException ex, HttpServletRequest request) {
        var fieldErrors = ex.getBindingResult().getFieldErrors().stream()
                .collect(Collectors.toMap(
                        e -> e.getField(),
                        e -> e.getDefaultMessage() != null ? e.getDefaultMessage() : "invalid",
                        (a, b) -> a
                ));
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.withFieldErrors(400, "Bad Request", "VALIDATION_FAILED",
                        "Validation failed", request.getRequestURI(), fieldErrors));
    }

    /**
     * Client-disconnect on an async/SSE response. The response is committed with
     * {@code text/event-stream}, so writing a JSON error body fails. Just log at
     * debug and return — Spring won't attempt to serialize a {@code void} return.
     */
    @ExceptionHandler({
            AsyncRequestNotUsableException.class,
            ClientAbortException.class
    })
    public void handleClientDisconnect(Exception ex) {
        log.debug("Client disconnected during response: {}", ex.getMessage());
    }

    /**
     * Other I/O failures. When the response is already committed (SSE stream, partial write) the
     * client is gone or mid-stream, so only log. Otherwise this is a genuine server-side failure
     * (e.g. reading an uploaded file) and must not be reported to the client as a silent 200.
     */
    @ExceptionHandler(IOException.class)
    public ResponseEntity<ErrorResponse> handleIo(IOException ex, HttpServletRequest request,
                                                  HttpServletResponse response) {
        if (response.isCommitted()) {
            log.debug("I/O error after response was committed: {}", ex.getMessage());
            return null;
        }
        log.error("I/O failure while handling {}", oneLine(request.getRequestURI()), ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ErrorResponse.of(500, "Internal Server Error", "IO_ERROR",
                        "An unexpected error occurred. Please try again later.", request.getRequestURI()));
    }

    /**
     * Unreadable body (malformed JSON, wrong field type) or a parameter that does not convert
     * ({@code ?from=bad-date}): the client's fault, not a server error.
     */
    @ExceptionHandler({HttpMessageNotReadableException.class, TypeMismatchException.class})
    public ResponseEntity<ErrorResponse> handleUnreadableRequest(Exception ex, HttpServletRequest request) {
        log.debug("Rejected unreadable request on {}: {}", oneLine(request.getRequestURI()), oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of(400, "Bad Request", "MALFORMED_REQUEST",
                        "The request body or parameters are malformed.", request.getRequestURI()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGeneral(Exception ex, HttpServletRequest request) {
        // Spring MVC's own exceptions (unknown URL, wrong method or media type, missing parameter,
        // upload too large...) carry their status: keep it instead of reporting a 500.
        if (ex instanceof org.springframework.web.ErrorResponse framework) {
            return frameworkError(framework, request);
        }
        log.error("Unhandled exception", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ErrorResponse.of(500, "Internal Server Error", "INTERNAL_ERROR",
                        "An unexpected error occurred. Please try again later.", request.getRequestURI()));
    }

    private static ResponseEntity<ErrorResponse> frameworkError(org.springframework.web.ErrorResponse ex,
                                                                HttpServletRequest request) {
        HttpStatusCode status = ex.getStatusCode();
        if (status.is5xxServerError()) {
            log.error("Framework error on {}", oneLine(request.getRequestURI()), (Throwable) ex);
        } else {
            log.debug("Rejected request on {}: {}",
                    oneLine(request.getRequestURI()), oneLine(((Throwable) ex).getMessage()));
        }
        HttpStatus known = HttpStatus.resolve(status.value());
        String reason = known != null ? known.getReasonPhrase() : "Error";
        String code = known != null ? known.name() : "HTTP_" + status.value();
        String message = ex.getBody().getDetail() != null ? ex.getBody().getDetail() : reason;
        return ResponseEntity.status(status)
                .headers(ex.getHeaders())
                .body(ErrorResponse.of(status.value(), reason, code, message, request.getRequestURI()));
    }

    /** Text from a request as it goes to the log: without line breaks, so it cannot forge an entry. */
    private static String oneLine(String text) {
        return text == null ? null : text.replace('\n', '_').replace('\r', '_');
    }
}
