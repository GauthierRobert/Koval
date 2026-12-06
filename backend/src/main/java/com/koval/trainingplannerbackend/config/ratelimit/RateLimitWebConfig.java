package com.koval.trainingplannerbackend.config.ratelimit;

import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Registers the path-based rate limits ({@link RateLimitRules}) on the MVC handlers. */
@Configuration(proxyBeanMethods = false)
public class RateLimitWebConfig implements WebMvcConfigurer {

    private final RequestRateLimiter rateLimiter;

    public RateLimitWebConfig(RequestRateLimiter rateLimiter) {
        this.rateLimiter = rateLimiter;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new RateLimitInterceptor(rateLimiter, RateLimitRules.defaults()));
    }
}
