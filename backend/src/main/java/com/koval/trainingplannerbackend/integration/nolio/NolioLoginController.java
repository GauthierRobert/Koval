package com.koval.trainingplannerbackend.integration.nolio;

import com.koval.trainingplannerbackend.auth.JwtService;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserResponseMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Sign-in with Nolio. Public endpoints (see SecurityConfig). The redirect URI is the same
 * frontend page as account linking ({@code /auth/nolio/callback}); that page tells the two
 * flows apart by their {@code state}.
 */
@RestController
@RequestMapping("/api/auth/nolio")
public class NolioLoginController {

    private static final Logger log = LoggerFactory.getLogger(NolioLoginController.class);

    private final NolioLoginService loginService;
    private final JwtService jwtService;
    private final UserResponseMapper userResponseMapper;

    public NolioLoginController(NolioLoginService loginService,
                                JwtService jwtService,
                                UserResponseMapper userResponseMapper) {
        this.loginService = loginService;
        this.jwtService = jwtService;
        this.userResponseMapper = userResponseMapper;
    }

    @GetMapping
    public ResponseEntity<Map<String, String>> getAuthUrl() {
        if (!loginService.isAvailable()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Nolio integration is not configured"));
        }
        return ResponseEntity.ok(Map.of("authUrl", loginService.authorizationUrl()));
    }

    @GetMapping("/callback")
    public ResponseEntity<Map<String, Object>> callback(@RequestParam String code) {
        try {
            User user = loginService.login(code);
            return ResponseEntity.ok(Map.of(
                    "token", jwtService.issueSessionToken(user),
                    "user", userResponseMapper.userToMap(user)));
        } catch (RuntimeException e) {
            log.warn("Nolio authentication failed ({}): {}", e.getClass().getSimpleName(), e.getMessage(), e);
            // details are logged, not returned
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication failed"));
        }
    }
}
