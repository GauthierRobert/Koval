package com.koval.trainingplannerbackend.config;

import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;

/**
 * Factory for outbound {@link RestTemplate}s with bounded timeouts. A bare
 * {@code new RestTemplate()} waits forever on a stalled provider, pinning the request (or an
 * async worker) until the client gives up.
 */
public final class RestTemplates {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(15);

    private RestTemplates() {}

    public static RestTemplate withTimeouts() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(CONNECT_TIMEOUT);
        factory.setReadTimeout(READ_TIMEOUT);
        return new RestTemplate(factory);
    }
}
