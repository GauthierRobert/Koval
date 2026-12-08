package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import com.koval.trainingplannerbackend.integration.coros.CorosActivitySyncService;
import com.koval.trainingplannerbackend.integration.wahoo.WahooActivitySyncService;
import com.koval.trainingplannerbackend.integration.garmin.GarminActivitySyncService;
import com.koval.trainingplannerbackend.integration.polar.PolarActivitySyncService;
import com.koval.trainingplannerbackend.integration.strava.StravaActivitySyncService;
import com.koval.trainingplannerbackend.integration.suunto.SuuntoActivitySyncService;
import com.koval.trainingplannerbackend.integration.zwift.ZwiftActivitySyncService;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Locale;

/**
 * MCP tool adapter for connected apps (Strava, Garmin, Polar, Suunto, COROS, Wahoo, Zwift): manual
 * activity import, delegating to each provider's existing sync service.
 */
@Service
public class McpIntegrationTools {

    private static final int MAX_SYNCS_PER_WINDOW = 5;
    private static final Duration SYNC_WINDOW = Duration.ofMinutes(10);
    private static final int DEFAULT_STRAVA_DAYS = 30;

    private final StravaActivitySyncService stravaSync;
    private final GarminActivitySyncService garminSync;
    private final PolarActivitySyncService polarSync;
    private final SuuntoActivitySyncService suuntoSync;
    private final CorosActivitySyncService corosSync;
    private final WahooActivitySyncService wahooSync;
    private final ZwiftActivitySyncService zwiftSync;
    private final RequestRateLimiter rateLimiter;

    public McpIntegrationTools(StravaActivitySyncService stravaSync,
                               GarminActivitySyncService garminSync,
                               PolarActivitySyncService polarSync,
                               SuuntoActivitySyncService suuntoSync,
                               CorosActivitySyncService corosSync,
                               WahooActivitySyncService wahooSync,
                               ZwiftActivitySyncService zwiftSync,
                               RequestRateLimiter rateLimiter) {
        this.stravaSync = stravaSync;
        this.garminSync = garminSync;
        this.polarSync = polarSync;
        this.suuntoSync = suuntoSync;
        this.corosSync = corosSync;
        this.wahooSync = wahooSync;
        this.zwiftSync = zwiftSync;
        this.rateLimiter = rateLimiter;
    }

    @Tool(description = "Import recent activities now from one of YOUR connected apps, when an activity "
            + "is missing from your history (activities normally arrive automatically). Providers: STRAVA "
            + "(last 'days' days, 1-90, default 30), POLAR (all new exercises), SUUNTO, COROS, WAHOO and ZWIFT "
            + "(recent history), GARMIN (asks Garmin to re-send the last days; activities arrive a few "
            + "minutes later, so the counts are 0 and status is REQUESTED). Already imported activities are "
            + "skipped. Fails if the app is not connected (connect it in Koval settings). Limited to "
            + "5 syncs per 10 minutes. Returns status, fetched/new/duplicate/error counts.")
    public SyncSummary syncActivities(
            @ToolParam(description = "Provider: STRAVA, GARMIN, POLAR, SUUNTO, COROS, WAHOO or ZWIFT") String provider,
            @ToolParam(required = false, description = "STRAVA only: days to look back, 1-90 (default 30). Ignored for other providers.") Integer days) {
        if (provider == null || provider.isBlank()) {
            throw new IllegalArgumentException("provider is required (STRAVA, GARMIN, POLAR, SUUNTO, COROS, WAHOO or ZWIFT).");
        }
        String userId = SecurityUtils.getCurrentUserId();
        rateLimiter.check("mcp-sync", userId, MAX_SYNCS_PER_WINDOW, SYNC_WINDOW);
        String p = provider.strip().toUpperCase(Locale.ROOT);
        return switch (p) {
            case "STRAVA" -> {
                var r = stravaSync.importHistory(userId, days != null ? days : DEFAULT_STRAVA_DAYS);
                yield SyncSummary.imported(p, r.totalFetched(), r.newlyImported(), r.skippedDuplicates(), r.skippedErrors());
            }
            case "POLAR" -> {
                var r = polarSync.importNewExercises(userId);
                yield SyncSummary.imported(p, r.totalFetched(), r.newlyImported(), r.skippedDuplicates(), r.skippedErrors());
            }
            case "SUUNTO" -> {
                var r = suuntoSync.importHistory(userId);
                yield SyncSummary.imported(p, r.totalFetched(), r.newlyImported(), r.skippedDuplicates(), r.skippedErrors());
            }
            case "COROS" -> {
                var r = corosSync.importHistory(userId);
                yield SyncSummary.imported(p, r.totalFetched(), r.newlyImported(), r.skippedDuplicates(), r.skippedErrors());
            }
            case "WAHOO" -> {
                var r = wahooSync.importHistory(userId);
                yield SyncSummary.imported(p, r.totalFetched(), r.newlyImported(), r.skippedDuplicates(), r.skippedErrors());
            }
            case "ZWIFT" -> {
                var r = zwiftSync.importHistory(userId);
                yield SyncSummary.imported(p, r.totalFetched(), r.newlyImported(), r.skippedDuplicates(), r.skippedErrors());
            }
            case "GARMIN" -> new SyncSummary(p,
                    garminSync.requestHistoryBackfill(userId).accepted() ? "REQUESTED" : "REJECTED", 0, 0, 0, 0);
            default -> throw new IllegalArgumentException(
                    "Unknown provider '" + provider + "'. Use STRAVA, GARMIN, POLAR, SUUNTO, COROS, WAHOO or ZWIFT.");
        };
    }

    /** Outcome of a manual sync. status: IMPORTED, REQUESTED (Garmin, async) or REJECTED. */
    public record SyncSummary(String provider, String status, int totalFetched, int newlyImported,
                              int skippedDuplicates, int skippedErrors) {
        static SyncSummary imported(String provider, int fetched, int imported, int duplicates, int errors) {
            return new SyncSummary(provider, "IMPORTED", fetched, imported, duplicates, errors);
        }
    }
}
