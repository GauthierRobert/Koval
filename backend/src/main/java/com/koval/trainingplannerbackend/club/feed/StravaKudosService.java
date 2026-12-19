package com.koval.trainingplannerbackend.club.feed;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.feed.dto.KudosResponse;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.integration.strava.StravaApiClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@Service
public class StravaKudosService {

    private static final Logger log = LoggerFactory.getLogger(StravaKudosService.class);

    private final ClubFeedEventRepository feedEventRepository;
    private final UserService userService;
    private final StravaApiClient stravaApiClient;
    private final ClubFeedSseBroadcaster broadcaster;
    private final ClubAuthorizationService authorizationService;
    private final ClubFeedEventStore eventStore;

    public StravaKudosService(ClubFeedEventRepository feedEventRepository,
                              UserService userService,
                              StravaApiClient stravaApiClient,
                              ClubFeedSseBroadcaster broadcaster,
                              ClubAuthorizationService authorizationService,
                              ClubFeedEventStore eventStore) {
        this.feedEventRepository = feedEventRepository;
        this.userService = userService;
        this.stravaApiClient = stravaApiClient;
        this.broadcaster = broadcaster;
        this.authorizationService = authorizationService;
        this.eventStore = eventStore;
    }

    /**
     * Give Strava kudos from the requesting user to all athletes in a feed event
     * who have a linked Strava activity. The caller must be an active member of {@code clubId}
     * and the event must belong to that club.
     */
    public KudosResponse giveKudosToAll(String requestingUserId, String clubId, String feedEventId) {
        authorizationService.requireActiveMember(requestingUserId, clubId);
        ClubFeedEvent event = feedEventRepository.findById(feedEventId)
                .filter(e -> clubId.equals(e.getClubId()))
                .orElseThrow(() -> new ResourceNotFoundException("Feed event not found"));

        User requestingUser = userService.findById(requestingUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        if (requestingUser.getStravaRefreshToken() == null || requestingUser.getStravaRefreshToken().isBlank()) {
            throw new IllegalStateException("Strava is not connected for this user");
        }

        if (event.getKudosGivenBy().contains(requestingUserId)) {
            throw new IllegalStateException("Kudos already given by this user");
        }

        List<ClubFeedEvent.CompletionEntry> targets = event.getCompletions().stream()
                .filter(c -> c.stravaActivityId() != null)
                .filter(c -> !c.userId().equals(requestingUserId))
                .toList();

        List<KudosResponse.KudosResultDto> results = new ArrayList<>();
        List<ClubFeedEvent.KudosResult> recorded = new ArrayList<>();
        int successCount = 0;
        int failCount = 0;

        // Each Strava POST is independent network I/O — fan out so total latency
        // is dominated by the slowest call rather than the sum of all calls. One virtual thread
        // per blocking POST, so they never occupy the CPU-sized common ForkJoinPool.
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<CompletableFuture<KudosCallOutcome>> futures = targets.stream()
                    .map(c -> CompletableFuture.supplyAsync(() -> postOneKudos(requestingUser, c), executor))
                    .toList();

            LocalDateTime now = LocalDateTime.now();

            // Joined in target order: results keep the same order as before.
            for (CompletableFuture<KudosCallOutcome> f : futures) {
                KudosCallOutcome o = f.join();
                results.add(new KudosResponse.KudosResultDto(
                        o.completion.displayName(), o.completion.stravaActivityId(), o.success, o.errorMessage));
                recorded.add(new ClubFeedEvent.KudosResult(
                        o.completion.userId(), o.completion.stravaActivityId(),
                        requestingUserId, o.success, o.errorMessage, now));
                if (o.success) successCount++; else failCount++;
            }
        }

        eventStore.recordKudos(event.getId(), recorded, requestingUserId);

        // Broadcast kudos update
        broadcaster.broadcast(event.getClubId(), "kudos_update",
                new KudosUpdatePayload(event.getId(), requestingUserId, successCount));

        return new KudosResponse(results, successCount, failCount);
    }

    private KudosCallOutcome postOneKudos(User requestingUser, ClubFeedEvent.CompletionEntry completion) {
        try {
            stravaApiClient.giveKudos(requestingUser, completion.stravaActivityId());
            return new KudosCallOutcome(completion, true, null);
        } catch (RuntimeException e) {
            log.warn("Failed to give kudos to activity {}: {}", completion.stravaActivityId(), e.getMessage());
            return new KudosCallOutcome(completion, false, e.getMessage());
        }
    }

    private record KudosCallOutcome(ClubFeedEvent.CompletionEntry completion, boolean success, String errorMessage) {}

    private record KudosUpdatePayload(String feedEventId, String givenByUserId, int successCount) {}
}
