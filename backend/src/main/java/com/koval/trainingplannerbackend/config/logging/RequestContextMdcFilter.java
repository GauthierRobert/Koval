package com.koval.trainingplannerbackend.config.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Puts the request context into the logging MDC for the whole request and echoes the request id
 * in the {@code X-Request-Id} response header, so a user-reported id can be found in the logs.
 *
 * <ul>
 *   <li>{@code traceId}: from {@code traceparent} (W3C) or {@code X-Cloud-Trace-Context} (Cloud
 *       Run's front end always sets one), used by {@link GcpStructuredLogFormatter} to group the
 *       request's logs.</li>
 *   <li>{@code requestId}: a well-formed incoming {@code X-Request-Id}, else the trace id, else a
 *       generated one.</li>
 *   <li>{@code httpMethod}, {@code httpPath} (no query string: it may carry codes or tokens).</li>
 * </ul>
 * {@code userId} is added once the caller is authenticated by {@link UserMdcFilter}.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RequestContextMdcFilter extends OncePerRequestFilter {

    public static final String REQUEST_ID_HEADER = "X-Request-Id";
    public static final String REQUEST_ID = "requestId";
    public static final String TRACE_ID = "traceId";
    public static final String HTTP_METHOD = "httpMethod";
    public static final String HTTP_PATH = "httpPath";

    private static final Pattern SAFE_ID = Pattern.compile("[A-Za-z0-9._\\-]{8,64}");
    private static final Pattern TRACEPARENT =
            Pattern.compile("[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}");
    private static final Pattern CLOUD_TRACE = Pattern.compile("([0-9a-fA-F]{32})(/.*)?");
    private static final int MAX_PATH_LENGTH = 256;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String traceId = traceId(request);
        String requestId = requestId(request, traceId);
        try {
            MDC.put(REQUEST_ID, requestId);
            if (traceId != null) MDC.put(TRACE_ID, traceId);
            MDC.put(HTTP_METHOD, request.getMethod());
            MDC.put(HTTP_PATH, truncate(request.getRequestURI()));
            response.setHeader(REQUEST_ID_HEADER, requestId);
            chain.doFilter(request, response);
        } finally {
            MDC.remove(REQUEST_ID);
            MDC.remove(TRACE_ID);
            MDC.remove(HTTP_METHOD);
            MDC.remove(HTTP_PATH);
            MDC.remove(UserMdcFilter.USER_ID);
        }
    }

    static String traceId(HttpServletRequest request) {
        String traceparent = request.getHeader("traceparent");
        if (traceparent != null) {
            var m = TRACEPARENT.matcher(traceparent.trim());
            if (m.matches()) return m.group(1);
        }
        String cloudTrace = request.getHeader("X-Cloud-Trace-Context");
        if (cloudTrace != null) {
            var m = CLOUD_TRACE.matcher(cloudTrace.trim().split(";", 2)[0]);
            if (m.matches()) return m.group(1).toLowerCase();
        }
        return null;
    }

    static String requestId(HttpServletRequest request, String traceId) {
        String incoming = request.getHeader(REQUEST_ID_HEADER);
        if (incoming != null && SAFE_ID.matcher(incoming).matches()) return incoming;
        if (traceId != null) return traceId;
        return UUID.randomUUID().toString().replace("-", "");
    }

    private static String truncate(String path) {
        if (path == null) return "";
        return path.length() <= MAX_PATH_LENGTH ? path : path.substring(0, MAX_PATH_LENGTH);
    }
}
