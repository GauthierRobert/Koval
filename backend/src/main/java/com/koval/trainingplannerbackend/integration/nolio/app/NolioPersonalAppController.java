package com.koval.trainingplannerbackend.integration.nolio.app;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The caller's own Nolio API app ("bring your own app"): read, save, remove. Secrets are
 * write-only.
 */
@RestController
@RequestMapping("/api/integration/nolio/personal-app")
public class NolioPersonalAppController {

    private final NolioPersonalAppService service;

    public NolioPersonalAppController(NolioPersonalAppService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<NolioPersonalAppResponse> get() {
        return ResponseEntity.ok(service.get(SecurityUtils.getCurrentUserId()));
    }

    @PutMapping
    public ResponseEntity<NolioPersonalAppResponse> save(@Valid @RequestBody SaveNolioPersonalAppRequest request) {
        return ResponseEntity.ok(service.save(SecurityUtils.getCurrentUserId(), request));
    }

    @DeleteMapping
    public ResponseEntity<NolioPersonalAppResponse> delete() {
        return ResponseEntity.ok(service.delete(SecurityUtils.getCurrentUserId()));
    }
}
