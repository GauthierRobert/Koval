package com.koval.trainingplannerbackend.integration.strava;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.activity.ActivityProvider;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.Optional;

/**
 * Applies the Strava webhook events that follow an import: an activity edited or deleted on
 * Strava, and the athlete revoking Koval's access.
 *
 * <p>A session is "Strava-owned" when Strava is the only connected app attached to it and it was
 * created by the Strava import (not recorded in Koval and uploaded to Strava, not merged with
 * another app). Only Strava-owned sessions follow a sport change or a deletion on Strava; for the
 * others the Strava link is dropped and the session itself is kept.
 */
@Service
public class StravaActivityLifecycleService {

    private static final Logger log = LoggerFactory.getLogger(StravaActivityLifecycleService.class);

    private final CompletedSessionRepository sessionRepository;
    private final SessionService sessionService;
    private final StravaActivitySyncService syncService;
    private final UserRepository userRepository;
    private final StravaApiClient apiClient;

    public StravaActivityLifecycleService(CompletedSessionRepository sessionRepository,
                                          SessionService sessionService,
                                          StravaActivitySyncService syncService,
                                          UserRepository userRepository,
                                          StravaApiClient apiClient) {
        this.sessionRepository = sessionRepository;
        this.sessionService = sessionService;
        this.syncService = syncService;
        this.userRepository = userRepository;
        this.apiClient = apiClient;
    }

    /**
     * Activity edited on Strava (title, sport type, visibility). The webhook is unauthenticated,
     * so the event is only a hint: the activity is read back from Strava and its current name and
     * type are applied. An activity not imported yet (its create event was missed) is imported now.
     */
    public void applyUpdate(User user, String stravaActivityId) {
        Optional<CompletedSession> found = sessionRepository.findByUserIdAndStravaActivityId(user.getId(), stravaActivityId);
        if (found.isEmpty()) {
            syncService.importSingleActivity(user, stravaActivityId);
            return;
        }
        Optional<Map<String, Object>> activity = apiClient.findActivity(user, stravaActivityId)
                .filter(a -> StravaActivitySyncService.isOwnedBy(a, user));
        if (activity.isEmpty()) {
            log.debug("Strava activity {} not readable for athlete {}; update ignored", stravaActivityId, user.getStravaId());
            return;
        }
        CompletedSession session = found.get();
        boolean changed = false;
        if (activity.get().get("name") instanceof String title && !title.isBlank() && !title.equals(session.getTitle())) {
            session.setTitle(title);
            changed = true;
        }
        if (activity.get().get("type") instanceof String type && isStravaOwned(session)) {
            String sport = StravaActivityMapper.mapSportType(type);
            if (!sport.equals(session.getSportType())) {
                session.setSportType(sport);
                changed = true;
            }
        }
        if (changed) {
            sessionRepository.save(session);
            log.info("Updated session {} from Strava activity {}", session.getId(), stravaActivityId);
        }
    }

    /**
     * Activity deleted on Strava. A Strava-owned session is deleted like a deletion from the
     * history (FIT removed, a linked planned workout goes back to PENDING); any other session only
     * loses its Strava link. The deletion is checked with Strava first (the webhook is
     * unauthenticated): an activity Strava still returns is left alone.
     */
    public void applyDelete(User user, String stravaActivityId) {
        Optional<CompletedSession> found = sessionRepository.findByUserIdAndStravaActivityId(user.getId(), stravaActivityId);
        if (found.isEmpty()) return;
        if (apiClient.findActivity(user, stravaActivityId).isPresent()) {
            log.warn("Strava delete event for activity {} that still exists; ignored", stravaActivityId);
            return;
        }
        CompletedSession session = found.get();
        if (isStravaOwned(session)) {
            sessionService.deleteSession(session.getId(), user.getId());
            log.info("Deleted session {}: Strava activity {} was deleted", session.getId(), stravaActivityId);
        } else {
            session.setStravaActivityId(null);
            sessionRepository.save(session);
            log.info("Unlinked session {} from deleted Strava activity {}", session.getId(), stravaActivityId);
        }
    }

    /**
     * The athlete revoked Koval on Strava: the stored tokens are useless, so they are cleared, as
     * the disconnect does. The Strava athlete id is kept because it may be the account's login.
     * Strava is asked first (the webhook is unauthenticated): while the stored tokens still work,
     * nothing is cleared.
     */
    public void deauthorize(String stravaAthleteId) {
        userRepository.findByStravaId(stravaAthleteId).ifPresent(user -> {
            if (apiClient.hasValidAuthorization(user)) {
                log.warn("Strava deauthorization event for user {} whose access still works; ignored", user.getId());
                return;
            }
            user.setStravaAccessToken(null);
            user.setStravaRefreshToken(null);
            user.setStravaTokenExpiresAt(null);
            user.setStravaLastSyncAt(null);
            userRepository.save(user);
            log.info("Strava access revoked by user {}; tokens cleared", user.getId());
        });
    }

    static boolean isStravaOwned(CompletedSession session) {
        return Boolean.FALSE.equals(session.getSyntheticCompletion())
                && !ActivityProvider.hasOtherProviderId(session, ActivityProvider.STRAVA);
    }
}
