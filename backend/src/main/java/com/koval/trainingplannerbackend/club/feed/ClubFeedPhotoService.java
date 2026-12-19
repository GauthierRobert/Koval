package com.koval.trainingplannerbackend.club.feed;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.feed.dto.PhotoEnrichmentResponse;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.media.MediaPurpose;
import com.koval.trainingplannerbackend.media.MediaService;
import com.koval.trainingplannerbackend.media.dto.MediaResponse;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

/**
 * Photo enrichments attached by members to existing feed events
 * (e.g. participants posting pictures on a session-completion event).
 */
@Service
public class ClubFeedPhotoService {

    private final ClubFeedEventStore feedEventStore;
    private final ClubAuthorizationService authorizationService;
    private final MediaService mediaService;
    private final UserService userService;
    private final ClubFeedSseBroadcaster broadcaster;
    private final ClubFeedMediaResolver mediaResolver;

    public ClubFeedPhotoService(ClubFeedEventStore feedEventStore,
                                ClubAuthorizationService authorizationService,
                                MediaService mediaService,
                                UserService userService,
                                ClubFeedSseBroadcaster broadcaster,
                                ClubFeedMediaResolver mediaResolver) {
        this.feedEventStore = feedEventStore;
        this.authorizationService = authorizationService;
        this.mediaService = mediaService;
        this.userService = userService;
        this.broadcaster = broadcaster;
        this.mediaResolver = mediaResolver;
    }

    /**
     * Attach one or more user-uploaded photos to a feed event. The mediaIds must
     * already be confirmed and have purpose FEED_POST_ENRICHMENT.
     */
    public List<PhotoEnrichmentResponse> attachPhotos(String userId, String clubId,
                                                      String feedEventId, List<String> mediaIds) {
        authorizationService.requireActiveMember(userId, clubId);
        if (mediaIds == null || mediaIds.isEmpty()) {
            throw new IllegalArgumentException("mediaIds is required");
        }
        if (!feedEventStore.exists(clubId, feedEventId)) {
            throw new ResourceNotFoundException("Feed event not found");
        }

        mediaService.requireOwnedAndConfirmed(userId, mediaIds, MediaPurpose.FEED_POST_ENRICHMENT);

        User author = userService.findById(userId).orElseThrow();
        List<ClubFeedEvent.MediaEnrichment> enrichments = new ArrayList<>(mediaIds.size());
        List<PhotoEnrichmentResponse> added = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();
        Function<String, MediaResponse> media = mediaResolver.resolverForIds(mediaIds);
        for (String mediaId : mediaIds) {
            ClubFeedEvent.MediaEnrichment enrichment = new ClubFeedEvent.MediaEnrichment(
                    UUID.randomUUID().toString(),
                    mediaId,
                    userId,
                    author.getDisplayName(),
                    author.getProfilePicture(),
                    now);
            enrichments.add(enrichment);
            added.add(PhotoEnrichmentResponse.from(enrichment, media));
        }
        // Atomic $push: photos attached concurrently (and comments/reactions) are all kept.
        if (!feedEventStore.pushPhotoEnrichments(clubId, feedEventId, enrichments, now)) {
            throw new ResourceNotFoundException("Feed event not found");
        }

        Map<String, Object> payload = new HashMap<>();
        payload.put("feedEventId", feedEventId);
        payload.put("enrichments", added);
        broadcaster.broadcast(clubId, "feed_photo_added", payload);

        return added;
    }

    /**
     * Detach a single enrichment. The author of the enrichment, or any
     * admin/coach of the club, can detach.
     */
    public void detachPhoto(String userId, String clubId, String feedEventId, String enrichmentId) {
        authorizationService.requireActiveMember(userId, clubId);
        ClubFeedEvent event = feedEventStore.findWithPhotoEnrichment(clubId, feedEventId, enrichmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Feed event not found"));

        // Partial document (only this enrichment loaded): never saved.
        ClubFeedEvent.MediaEnrichment target = event.getPhotoEnrichments().stream()
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Photo enrichment not found"));

        boolean isAuthor = target.contributedByUserId().equals(userId);
        boolean isAdmin = authorizationService.isAdminOrCoach(userId, clubId);
        if (!isAuthor && !isAdmin) {
            throw new ForbiddenOperationException("Only the contributor or an admin can remove this photo");
        }

        feedEventStore.pullPhotoEnrichment(clubId, feedEventId, enrichmentId, LocalDateTime.now());

        Map<String, Object> payload = new HashMap<>();
        payload.put("feedEventId", feedEventId);
        payload.put("enrichmentId", enrichmentId);
        broadcaster.broadcast(clubId, "feed_photo_removed", payload);
    }
}
