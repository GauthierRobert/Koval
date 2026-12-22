package com.koval.trainingplannerbackend.club.feed;

import com.koval.trainingplannerbackend.club.feed.dto.ReactionStateResponse;
import com.koval.trainingplannerbackend.club.feed.dto.ReactionUpdatePayload;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.Set;

/**
 * Lightweight emoji reactions on feed events and on comments.
 * Distinct from {@code kudosGivenBy} (Strava-synced kudos), which is preserved as-is.
 *
 * <p>Toggles are targeted atomic updates ({@link ClubFeedEventStore}), so concurrent reactions on the
 * same event never overwrite each other.
 */
@Service
public class ClubFeedReactionService {

    /** Server allowlist — keeps reactions tasteful and avoids unbounded emoji growth. */
    private static final Set<String> ALLOWED_EMOJI = Set.of(
            "fire", "muscle", "clap", "heart", "party", "raise");

    private final ClubFeedEventStore feedEventStore;
    private final ClubAuthorizationService authorizationService;
    private final ClubFeedSseBroadcaster broadcaster;

    public ClubFeedReactionService(ClubFeedEventStore feedEventStore,
                                   ClubAuthorizationService authorizationService,
                                   ClubFeedSseBroadcaster broadcaster) {
        this.feedEventStore = feedEventStore;
        this.authorizationService = authorizationService;
        this.broadcaster = broadcaster;
    }

    public ReactionStateResponse toggleEventReaction(String userId, String clubId,
                                                     String feedEventId, String emoji) {
        // The emoji is used in a field path: only allowlisted keys get past this point.
        validateEmoji(emoji);
        authorizationService.requireActiveMember(userId, clubId);
        LocalDateTime now = LocalDateTime.now();

        Optional<Set<String>> afterRemove = feedEventStore.removeEventReaction(clubId, feedEventId, emoji, userId, now);
        boolean added = afterRemove.isEmpty();
        Set<String> users = added
                ? feedEventStore.addEventReaction(clubId, feedEventId, emoji, userId, now)
                        .orElseThrow(() -> new ResourceNotFoundException("Feed event not found"))
                : afterRemove.get();

        int count = users.size();
        broadcaster.broadcast(clubId, "reaction_update",
                new ReactionUpdatePayload(feedEventId, null, emoji, count, userId, added));
        return new ReactionStateResponse(feedEventId, null, emoji, count, added);
    }

    public ReactionStateResponse toggleCommentReaction(String userId, String clubId,
                                                       String feedEventId, String commentId, String emoji) {
        validateEmoji(emoji);
        authorizationService.requireActiveMember(userId, clubId);
        LocalDateTime now = LocalDateTime.now();

        Optional<Set<String>> afterRemove = feedEventStore.removeCommentReaction(
                clubId, feedEventId, commentId, emoji, userId, now);
        boolean added = afterRemove.isEmpty();
        Set<String> users = added
                ? feedEventStore.addCommentReaction(clubId, feedEventId, commentId, emoji, userId, now)
                        .orElseThrow(() -> new IllegalArgumentException(
                                feedEventStore.exists(clubId, feedEventId) ? "Comment not found" : "Feed event not found"))
                : afterRemove.get();

        int count = users.size();
        broadcaster.broadcast(clubId, "reaction_update",
                new ReactionUpdatePayload(feedEventId, commentId, emoji, count, userId, added));
        return new ReactionStateResponse(feedEventId, commentId, emoji, count, added);
    }

    private static void validateEmoji(String emoji) {
        if (emoji == null || !ALLOWED_EMOJI.contains(emoji)) {
            throw new IllegalArgumentException("Unsupported reaction emoji");
        }
    }
}
