package com.koval.trainingplannerbackend.config.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Adds the authenticated caller's id to the logging MDC. Placed in the security filter chain right
 * after the JWT filter (see {@code SecurityConfig}); deliberately not a bean, so the servlet
 * container does not register it a second time outside the chain.
 */
public class UserMdcFilter extends OncePerRequestFilter {

    public static final String USER_ID = "userId";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && !(auth instanceof AnonymousAuthenticationToken)
                && auth.getPrincipal() instanceof String userId && !userId.isBlank()) {
            MDC.put(USER_ID, userId);
        }
        // Removed by RequestContextMdcFilter at the end of the request.
        chain.doFilter(request, response);
    }
}
