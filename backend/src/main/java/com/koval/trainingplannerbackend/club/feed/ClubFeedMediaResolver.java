package com.koval.trainingplannerbackend.club.feed;

import com.koval.trainingplannerbackend.media.Media;
import com.koval.trainingplannerbackend.media.MediaService;
import com.koval.trainingplannerbackend.media.dto.MediaResponse;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

/**
 * Tiny indirection around {@link MediaService} for use by feed-event response DTOs:
 * resolves a mediaId to its full read DTO when the media exists and is confirmed,
 * otherwise returns null. Existing as a separate bean so any feed-side service can
 * pass its {@link #resolve} method as a {@code Function<String, MediaResponse>}.
 */
@Component
public class ClubFeedMediaResolver {

    private final MediaService mediaService;

    public ClubFeedMediaResolver(MediaService mediaService) {
        this.mediaService = mediaService;
    }

    /**
     * Resolver for a whole page of events: loads every referenced media document in one query
     * instead of one lookup per photo/attachment.
     */
    public Function<String, MediaResponse> resolverFor(Collection<ClubFeedEvent> events) {
        Set<String> mediaIds = new HashSet<>();
        for (ClubFeedEvent e : events) {
            if (e.getPhotoEnrichments() != null) {
                e.getPhotoEnrichments().forEach(p -> mediaIds.add(p.mediaId()));
            }
            if (e.getAnnouncementAttachments() != null) {
                e.getAnnouncementAttachments().forEach(a -> mediaIds.add(a.mediaId()));
            }
        }
        return resolverForIds(mediaIds);
    }

    /** Resolver for a known set of media ids: one query for all of them. */
    public Function<String, MediaResponse> resolverForIds(Collection<String> ids) {
        Set<String> mediaIds = new HashSet<>(ids);
        mediaIds.remove(null);
        Map<String, Media> byId = mediaService.findAllById(mediaIds);
        Map<String, MediaResponse> resolved = new HashMap<>();
        return mediaId -> {
            Media media = byId.get(mediaId);
            if (media == null || !Boolean.TRUE.equals(media.getConfirmed())) return null;
            return resolved.computeIfAbsent(mediaId, id -> mediaService.buildMediaResponse(media));
        };
    }

    public MediaResponse resolve(String mediaId) {
        return mediaService.findById(mediaId)
                .filter(m -> Boolean.TRUE.equals(m.getConfirmed()))
                .map(mediaService::buildMediaResponse)
                .orElse(null);
    }
}
