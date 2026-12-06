package com.koval.trainingplannerbackend.config;

import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.util.matcher.AnyRequestMatcher;

/**
 * Response headers for a JSON API that no browser should render or frame:
 * HSTS, {@code nosniff}, {@code X-Frame-Options: DENY}, {@code Referrer-Policy: no-referrer} and a
 * CSP that forbids loading anything if a response is ever opened as a document.
 * Cache-Control {@code no-store} stays on (Spring Security default) for every response.
 */
public final class SecurityHeaders {

    static final String API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    private static final long HSTS_MAX_AGE_SECONDS = 365L * 24 * 60 * 60;

    private SecurityHeaders() {}

    /**
     * @param prod in prod TLS ends at Cloud Run's front end, so the app sees plain HTTP: HSTS is then
     *             written on every response instead of only on requests the app sees as secure.
     */
    public static void apply(HeadersConfigurer<HttpSecurity> headers, boolean prod) {
        headers
                .contentTypeOptions(Customizer.withDefaults())
                .frameOptions(HeadersConfigurer.FrameOptionsConfig::deny)
                .referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.NO_REFERRER))
                .contentSecurityPolicy(csp -> csp.policyDirectives(API_CSP))
                .httpStrictTransportSecurity(hsts -> {
                    hsts.includeSubDomains(true).maxAgeInSeconds(HSTS_MAX_AGE_SECONDS);
                    if (prod) {
                        hsts.requestMatcher(AnyRequestMatcher.INSTANCE);
                    }
                });
    }
}
