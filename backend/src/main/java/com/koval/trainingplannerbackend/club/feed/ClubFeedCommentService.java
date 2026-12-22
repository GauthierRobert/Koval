package com.koval.trainingplannerbackend.club.feed;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.feed.dto.CommentUpdatePayload;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.membership.ClubMemberRole;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.notification.NotificationService;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Threaded comments on feed events: top-level comments and one-level replies,
 * with @mentions, edit/delete authorization, and SSE broadcasts.
 */
@Service
public class ClubFeedCommentService {

    private static final int NOTIFICATION_PREVIEW_CHARS = 100;

    private final ClubFeedEventStore feedEventStore;
    private final ClubAuthorizationService authorizationService;
    private final UserService userService;
    private final NotificationService notificationService;
    private final ClubFeedSseBroadcaster broadcaster;
    private final MentionResolver mentionResolver;

    public ClubFeedCommentService(ClubFeedEventStore feedEventStore,
                                  ClubAuthorizationService authorizationService,
                                  UserService userService,
                                  NotificationService notificationService,
                                  ClubFeedSseBroadcaster broadcaster,
                                  MentionResolver mentionResolver) {
        this.feedEventStore = feedEventStore;
        this.authorizationService = authorizationService;
        this.userService = userService;
        this.notificationService = notificationService;
        this.broadcaster = broadcaster;
        this.mentionResolver = mentionResolver;
    }

    /**
     * Add a comment or reply with optional mentions. Pass {@code parentCommentId} to
     * make this a reply; replies must point at a top-level comment (one-level depth).
     */
    public ClubFeedEvent.CommentEntry addComment(String userId, String clubId, String feedEventId,
                                                 String content, String parentCommentId,
                                                 List<String> mentionUserIds) {
        authorizationService.requireActiveMember(userId, clubId);

        ClubFeedEvent.CommentEntry parent = null;
        if (parentCommentId != null) {
            parent = requireEventWithComment(clubId, feedEventId, parentCommentId).getComments().stream()
                    .findFirst()
                    .orElseThrow(() -> new ResourceNotFoundException("Parent comment not found"));
            if (parent.parentCommentId() != null) {
                throw new IllegalStateException("Replies are limited to one level deep");
            }
        } else if (!feedEventStore.exists(clubId, feedEventId)) {
            throw new ResourceNotFoundException("Feed event not found");
        }

        User author = userService.findById(userId).orElseThrow();
        String commentId = UUID.randomUUID().toString();

        List<ClubFeedEvent.MentionRef> mentions = mentionResolver.resolve(
                clubId, mentionUserIds,
                parentCommentId == null ? MentionResolver.CONTEXT_COMMENT : MentionResolver.CONTEXT_REPLY,
                commentId);

        ClubFeedEvent.CommentEntry comment = new ClubFeedEvent.CommentEntry(
                commentId,
                userId,
                author.getDisplayName(),
                author.getProfilePicture(),
                content,
                LocalDateTime.now(),
                null,
                parentCommentId,
                new HashMap<>(),
                mentions);

        // Atomic $push: concurrent comments on the same event are all kept. A reply is only added
        // while its parent still exists.
        if (!feedEventStore.pushComment(clubId, feedEventId, parentCommentId, comment, LocalDateTime.now())) {
            throw new IllegalArgumentException(parentCommentId == null ? "Feed event not found" : "Parent comment not found");
        }

        String broadcastEvent = parentCommentId == null ? "comment_update" : "comment_reply_added";
        broadcaster.broadcast(clubId, broadcastEvent, new CommentUpdatePayload(feedEventId, comment));

        notifyParentAndMentions(clubId, feedEventId, commentId, userId, author, content, parent, mentions);
        return comment;
    }

    /**
     * Edit an existing comment. Only the original author may edit.
     */
    public ClubFeedEvent.CommentEntry updateComment(String userId, String clubId, String feedEventId,
                                                    String commentId, String content) {
        authorizationService.requireActiveMember(userId, clubId);

        ClubFeedEvent.CommentEntry existing = findComment(clubId, feedEventId, commentId);

        if (!userId.equals(existing.userId())) {
            throw new ForbiddenOperationException("Only the author can edit this comment");
        }

        LocalDateTime now = LocalDateTime.now();
        ClubFeedEvent.CommentEntry updated = new ClubFeedEvent.CommentEntry(
                existing.id(), existing.userId(), existing.displayName(), existing.profilePicture(),
                content, existing.createdAt(), now,
                existing.parentCommentId(),
                existing.reactions() != null ? existing.reactions() : new HashMap<>(),
                existing.mentions() != null ? existing.mentions() : List.of());

        // Positional $set of the edited fields only: reactions/replies added meanwhile are kept.
        if (!feedEventStore.editComment(clubId, feedEventId, commentId, content, now)) {
            throw new ResourceNotFoundException("Comment not found");
        }

        broadcaster.broadcast(clubId, "comment_edited", new CommentUpdatePayload(feedEventId, updated));
        return updated;
    }

    /**
     * Delete a comment. Author may delete; admins/coaches/owners may also delete
     * for moderation. Deleting a top-level comment cascades to its replies.
     */
    public void deleteComment(String userId, String clubId, String feedEventId, String commentId) {
        ClubMembership membership = authorizationService.requireActiveMember(userId, clubId);

        ClubFeedEvent.CommentEntry existing = findComment(clubId, feedEventId, commentId);

        boolean isAuthor = userId.equals(existing.userId());
        // Same as isAdminOrCoach on the (already ACTIVE) membership loaded above.
        boolean isAdmin = membership.getRole() != ClubMemberRole.MEMBER;
        if (!isAuthor && !isAdmin) {
            throw new ForbiddenOperationException("Only the author or an admin can delete this comment");
        }

        boolean isTopLevel = existing.parentCommentId() == null;
        feedEventStore.pullComment(clubId, feedEventId, commentId, isTopLevel, LocalDateTime.now());

        Map<String, Object> payload = new HashMap<>();
        payload.put("feedEventId", feedEventId);
        payload.put("commentId", commentId);
        broadcaster.broadcast(clubId, "comment_deleted", payload);
    }

    /** The event with only the given comment loaded (partial document: never save it). */
    private ClubFeedEvent requireEventWithComment(String clubId, String feedEventId, String commentId) {
        return feedEventStore.findWithComment(clubId, feedEventId, commentId)
                .orElseThrow(() -> new ResourceNotFoundException("Feed event not found"));
    }

    private ClubFeedEvent.CommentEntry findComment(String clubId, String feedEventId, String commentId) {
        return requireEventWithComment(clubId, feedEventId, commentId).getComments().stream()
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Comment not found"));
    }

    private void notifyParentAndMentions(String clubId, String feedEventId, String commentId,
                                         String authorId, User author, String content,
                                         ClubFeedEvent.CommentEntry parent,
                                         List<ClubFeedEvent.MentionRef> mentions) {
        Set<String> notified = new HashSet<>();
        if (parent != null && !parent.userId().equals(authorId)) {
            notificationService.sendToUsers(List.of(parent.userId()),
                    "New reply",
                    author.getDisplayName() + " replied: " + truncate(content, NOTIFICATION_PREVIEW_CHARS),
                    Map.of("type", "CLUB_REPLY", "clubId", clubId, "feedEventId", feedEventId,
                            "commentId", commentId),
                    "clubReply");
            notified.add(parent.userId());
        }
        Set<String> mentionedIds = mentionResolver.idsOf(mentions);
        mentionedIds.remove(authorId);
        mentionedIds.removeAll(notified);
        if (!mentionedIds.isEmpty()) {
            notificationService.sendToUsers(new ArrayList<>(mentionedIds),
                    "You were mentioned",
                    author.getDisplayName() + " mentioned you: " + truncate(content, NOTIFICATION_PREVIEW_CHARS),
                    Map.of("type", "CLUB_MENTION", "clubId", clubId, "feedEventId", feedEventId,
                            "commentId", commentId),
                    "clubMention");
        }
    }

    private static String truncate(String s, int maxLen) {
        if (s == null) return "";
        return s.length() <= maxLen ? s : s.substring(0, maxLen) + "...";
    }
}
