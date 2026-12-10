package com.koval.trainingplannerbackend;

import com.koval.trainingplannerbackend.auth.JwtAuthenticationFilter;
import com.koval.trainingplannerbackend.config.SecurityHeaders;
import com.koval.trainingplannerbackend.config.logging.RequestContextMdcFilter;
import com.koval.trainingplannerbackend.config.logging.UserMdcFilter;
import jakarta.servlet.DispatcherType;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final Environment environment;

    @Value("${cors.allowed-origins:http://localhost:4200,http://localhost:3000}")
    private String allowedOriginsRaw;

    @Value("${oauth.issuer:http://localhost:8080}")
    private String issuer;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthenticationFilter, Environment environment) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.environment = environment;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        boolean prod = environment.acceptsProfiles(Profiles.of("prod"));
        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(headers -> SecurityHeaders.apply(headers, prod))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, authException) -> {
                            String path = request.getServletPath();
                            if (path.startsWith("/mcp")) {
                                response.setHeader("WWW-Authenticate",
                                        "Bearer resource_metadata=\"" + issuer + "/.well-known/oauth-protected-resource\"");
                            }
                            response.sendError(401, "Unauthorized");
                        }))
                .authorizeHttpRequests(auth -> {
                    auth.dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()
                            .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                            .requestMatchers("/api/auth/strava", "/api/auth/strava/callback",
                                    "/api/auth/google", "/api/auth/google/callback",
                                    "/api/auth/google/mobile-callback", "/api/auth/mobile/exchange",
                                    "/api/auth/polar", "/api/auth/polar/callback",
                                    "/api/auth/garmin", "/api/auth/garmin/callback",
                                    "/api/auth/suunto", "/api/auth/suunto/callback",
                                    "/api/auth/nolio", "/api/auth/nolio/callback").permitAll();
                    if (!prod) {
                        auth.requestMatchers("/api/auth/dev/login").permitAll();
                    }
                    auth.requestMatchers("/api/integration/strava/webhook", "/api/integration/strava/webhook/**").permitAll()
                            .requestMatchers("/api/integration/nolio/webhook/**").permitAll()
                            .requestMatchers("/api/integration/polar/webhook").permitAll()
                            .requestMatchers("/api/integration/suunto/webhook").permitAll()
                            .requestMatchers("/api/integration/garmin/webhook").permitAll()
                            .requestMatchers("/api/integration/coros/webhook").permitAll()
                            .requestMatchers("/api/integration/wahoo/webhook").permitAll()
                            .requestMatchers("/.well-known/oauth-authorization-server",
                                    "/.well-known/oauth-protected-resource",
                                    "/.well-known/oauth-protected-resource/**",
                                    "/oauth/register", "/oauth/authorize", "/oauth/token",
                                    "/oauth/client-info").permitAll()
                            .requestMatchers("/actuator/health").permitAll()
                            .requestMatchers(HttpMethod.GET, "/api/skills", "/api/skills/**").permitAll()
                            .anyRequest().authenticated();
                })
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(new UserMdcFilter(), JwtAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        List<String> allowedOrigins = Arrays.asList(allowedOriginsRaw.split(","));
        configuration.setAllowedOrigins(allowedOrigins);
        configuration.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.addExposedHeader("Content-Disposition");
        configuration.addExposedHeader("X-Chat-History-Id");
        configuration.addExposedHeader(RequestContextMdcFilter.REQUEST_ID_HEADER);
        configuration.addExposedHeader("Retry-After");
        configuration.addExposedHeader("X-Power-Curve-Pending");
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(86400L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
