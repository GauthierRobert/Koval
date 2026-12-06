package com.koval.trainingplannerbackend.config.logging;

import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class RequestContextMdcFilterTest {

    private final RequestContextMdcFilter filter = new RequestContextMdcFilter();

    @Test
    void cloudTraceHeader_becomesTraceAndRequestId() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/trainings");
        request.addHeader("X-Cloud-Trace-Context", "105445AA7843BC8BF206B12000100000/1;o=1");
        MockHttpServletResponse response = new MockHttpServletResponse();
        Map<String, String> seen = new HashMap<>();

        filter.doFilter(request, response, (req, res) -> seen.putAll(MDC.getCopyOfContextMap()));

        assertThat(seen).containsEntry("traceId", "105445aa7843bc8bf206b12000100000")
                .containsEntry("requestId", "105445aa7843bc8bf206b12000100000")
                .containsEntry("httpMethod", "GET")
                .containsEntry("httpPath", "/api/trainings");
        assertThat(response.getHeader("X-Request-Id")).isEqualTo("105445aa7843bc8bf206b12000100000");
    }

    @Test
    void traceparent_takesPrecedenceOverCloudTrace() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("traceparent", "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01");
        request.addHeader("X-Cloud-Trace-Context", "105445aa7843bc8bf206b12000100000/1;o=1");

        assertThat(RequestContextMdcFilter.traceId(request)).isEqualTo("4bf92f3577b34da6a3ce929d0e0e4736");
    }

    @Test
    void wellFormedIncomingRequestId_isKept_malformedIsReplaced() {
        MockHttpServletRequest ok = new MockHttpServletRequest();
        ok.addHeader("X-Request-Id", "client-req-12345");
        assertThat(RequestContextMdcFilter.requestId(ok, null)).isEqualTo("client-req-12345");

        MockHttpServletRequest injected = new MockHttpServletRequest();
        injected.addHeader("X-Request-Id", "abc\n{\"severity\":\"ERROR\"}");
        String generated = RequestContextMdcFilter.requestId(injected, null);
        assertThat(generated).matches("[0-9a-f]{32}");
    }

    @Test
    void mdc_isClearedAfterRequest_includingUserId() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/x");

        filter.doFilter(request, new MockHttpServletResponse(), (req, res) -> MDC.put(UserMdcFilter.USER_ID, "u1"));

        assertThat(MDC.get("requestId")).isNull();
        assertThat(MDC.get(UserMdcFilter.USER_ID)).isNull();
    }
}
