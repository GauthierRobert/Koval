package com.koval.trainingplannerbackend.integration.strava;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.integration.activity.SyncResult;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/integration/strava")
public class StravaIntegrationController {

    private final StravaActivitySyncService syncService;
    private final StravaUploadService uploadService;

    public StravaIntegrationController(StravaActivitySyncService syncService,
                                       StravaUploadService uploadService) {
        this.syncService = syncService;
        this.uploadService = uploadService;
    }

    @PostMapping("/import-history")
    public SyncResult importHistory(
            @RequestParam(value = "days", required = false, defaultValue = "30") int days) {
        return syncService.importHistory(SecurityUtils.getCurrentUserId(), days);
    }

    @GetMapping("/status")
    public StravaActivitySyncService.SyncStatus status() {
        return syncService.getSyncStatus(SecurityUtils.getCurrentUserId());
    }

    /**
     * Uploads one of the caller's sessions (its FIT file) to Strava: used when a home-trainer
     * ride ends. Outcomes that need the athlete (not connected, reconnect for upload permission)
     * are reported in the status, not as errors.
     */
    @PostMapping("/sessions/{sessionId}/upload")
    public StravaUploadService.UploadResult upload(@PathVariable String sessionId) {
        return uploadService.upload(sessionId, SecurityUtils.getCurrentUserId());
    }

    @PostMapping("/sessions/{sessionId}/build-fit")
    public CompletedSession buildFit(@PathVariable String sessionId) {
        return syncService.buildFitForSession(sessionId, SecurityUtils.getCurrentUserId());
    }
}
