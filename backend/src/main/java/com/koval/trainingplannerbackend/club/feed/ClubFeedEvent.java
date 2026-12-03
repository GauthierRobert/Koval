package com.koval.trainingplannerbackend.club.feed;

import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Getter
@Setter
@Document(collection = "club_feed_events")
@CompoundIndexes({
        // Timeline paging: find by club, newest first.
        @CompoundIndex(name = "club_createdAt_idx", def = "{'clubId': 1, 'createdAt': -1}"),
        @CompoundIndex(name = "club_pinned_idx", def = "{'clubId': 1, 'pinned': 1, 'createdAt': -1}"),
        @CompoundIndex(name = "club_type_pinned_idx", def = "{'clubId': 1, 'type': 1, 'pinned': 1, 'createdAt': -1}"),
        @CompoundIndex(name = "club_session_type_idx", def = "{'clubSessionId': 1, 'type': 1}"),
        @CompoundIndex(name = "club_spotlight_expiry_idx", def = "{'type': 1, 'spotlightExpiresAt': 1}")
})
public class ClubFeedEvent {

    @Id
    private String id;
    private String clubId;
    private ClubFeedEventType type;
    private Boolean pinned;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    // --- SESSION_COMPLETION fields ---
    private String clubSessionId;
    private String sessionTitle;
    private String sessionSport;
    private LocalDateTime sessionScheduledAt;
    private List<CompletionEntry> completions = new ArrayList<>();
    private Set<String> kudosGivenBy = new HashSet<>();
    private List<KudosResult> kudosResults = new ArrayList<>();

    // --- RACE_COMPLETION fields ---
    private String raceGoalId;
    private String raceTitle;
    private LocalDate raceDate;
    private List<RaceCompletionEntry> raceCompletions = new ArrayList<>();

    // --- COACH_ANNOUNCEMENT fields ---
    private String authorId;
    private String authorName;
    private String authorProfilePicture;
    private String announcementContent;
    private List<AnnouncementAttachment> announcementAttachments = new ArrayList<>();

    // --- Comments ---
    private List<CommentEntry> comments = new ArrayList<>();

    // --- NEXT_GOAL fields ---
    private String goalTitle;
    private String goalSport;
    private LocalDate goalDate;
    private String goalLocation;
    private List<EngagedAthlete> engagedAthletes = new ArrayList<>();

    // --- GAZETTE_PUBLISHED fields ---
    private String gazetteEditionId;
    private Integer gazetteEditionNumber;
    private LocalDate gazettePeriodStart;
    private LocalDate gazettePeriodEnd;
    private int gazettePostCount;

    // --- Photo enrichments (any event type) ---
    private List<MediaEnrichment> photoEnrichments = new ArrayList<>();

    // --- Reactions: emoji code -> set of userIds (any event type) ---
    private Map<String, Set<String>> reactions = new HashMap<>();

    // --- Mentions denormalized (used for notification de-dupe and quick lookup) ---
    private List<MentionRef> mentionRefs = new ArrayList<>();

    // --- MEMBER_SPOTLIGHT fields ---
    private String spotlightedUserId;
    private String spotlightedDisplayName;
    private String spotlightedProfilePicture;
    private String spotlightTitle;
    private String spotlightMessage;
    private SpotlightBadge spotlightBadge;
    private LocalDateTime spotlightExpiresAt;

    // --- Embedded records ---

    public record CompletionEntry(
            String userId,
            String displayName,
            String profilePicture,
            String completedSessionId,
            String stravaActivityId,
            LocalDateTime completedAt) {}

    public record KudosResult(
            String athleteUserId,
            String stravaActivityId,
            String givenByUserId,
            boolean success,
            String errorMessage,
            LocalDateTime attemptedAt) {}

    public record RaceCompletionEntry(
            String userId,
            String displayName,
            String profilePicture,
            String finishTime,
            String stravaActivityId) {}

    public record EngagedAthlete(
            String userId,
            String displayName,
            String profilePicture,
            String priority,
            String targetTime) {}

    public record CommentEntry(
            String id,
            String userId,
            String displayName,
            String profilePicture,
            String content,
            LocalDateTime createdAt,
            LocalDateTime updatedAt,
            String parentCommentId,
            Map<String, Set<String>> reactions,
            List<MentionRef> mentions) {}

    public record MediaEnrichment(
            String id,
            String mediaId,
            String contributedByUserId,
            String contributedByDisplayName,
            String contributedByProfilePicture,
            LocalDateTime addedAt) {}

    public record AnnouncementAttachment(
            String id,
            String mediaId,
            LocalDateTime addedAt) {}

    public record MentionRef(
            String userId,
            String displayName,
            String contextType,
            String contextId) {}
}
