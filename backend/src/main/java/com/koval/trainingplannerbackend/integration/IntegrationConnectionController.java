package com.koval.trainingplannerbackend.integration;

import com.koval.trainingplannerbackend.auth.IntegrationProvider;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserResponseMapper;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** Uniform disconnect for every connected app: {@code DELETE /api/integration/{provider}}. */
@RestController
@RequestMapping("/api/integration")
public class IntegrationConnectionController {

    private final IntegrationDisconnectService disconnectService;
    private final UserResponseMapper userResponseMapper;

    public IntegrationConnectionController(IntegrationDisconnectService disconnectService,
                                           UserResponseMapper userResponseMapper) {
        this.disconnectService = disconnectService;
        this.userResponseMapper = userResponseMapper;
    }

    /**
     * Disconnects {@code provider} (strava, garmin, polar, suunto, coros, wahoo, zwift, nolio) and returns
     * the updated user, the same shape as {@code GET /api/auth/me}.
     */
    @DeleteMapping("/{provider}")
    public ResponseEntity<Map<String, Object>> disconnect(@PathVariable String provider) {
        IntegrationProvider target = IntegrationProvider.fromSlug(provider)
                .orElseThrow(() -> new ResourceNotFoundException("Integration", provider));
        User user = disconnectService.disconnect(SecurityUtils.getCurrentUserId(), target);
        return ResponseEntity.ok(userResponseMapper.userToMap(user));
    }
}
