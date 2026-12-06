package com.koval.trainingplannerbackend.config.ratelimit;

import jakarta.servlet.http.HttpServletRequest;

/** Resolves the caller's address for rate limiting. */
public final class ClientAddress {

    private ClientAddress() {}

    /**
     * Behind Cloud Run's front end the address it observed is the last X-Forwarded-For entry
     * (earlier entries are client-supplied and spoofable).
     */
    public static String of(HttpServletRequest request) {
        String xff = request.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            String[] parts = xff.split(",");
            String last = parts[parts.length - 1].trim();
            if (!last.isEmpty()) return last;
        }
        return request.getRemoteAddr();
    }
}
