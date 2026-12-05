package com.koval.trainingplannerbackend.integration;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class IntegrationAvailabilityController {

    private final IntegrationAvailabilityService availabilityService;

    public IntegrationAvailabilityController(IntegrationAvailabilityService availabilityService) {
        this.availabilityService = availabilityService;
    }

    /** Which provider connections the Connected apps panel can offer on this server. */
    @GetMapping("/api/integration/availability")
    public ResponseEntity<IntegrationAvailability> availability() {
        return ResponseEntity.ok(availabilityService.current());
    }
}
