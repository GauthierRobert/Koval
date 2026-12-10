package com.koval.trainingplannerbackend.club.feed;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.club.feed.dto.EngagementInsightsResponse;
import com.koval.trainingplannerbackend.club.feed.dto.EngagementInsightsResponse.MemberEngagement;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Computes per-member engagement metrics over a configurable lookback window.
 * Coach/admin only; helps identify dormant members worth re-engaging.
 *
 * Counts come from existing collections (no new persistence): comments and
 * reactions live denormalized inside {@code club_feed_events}; sessions live
 * in {@code completed_sessions}.
 */
@Service
public class ClubEngagementInsightsService {

    private static final int DEFAULT_DAYS = 30;
    private static final int MAX_DAYS = 180;

    private final ClubAuthorizationService authorizationService;
    private final ClubMembershipRepository membershipRepository;
    private final MongoTemplate mongoTemplate;
    private final UserRepository userRepository;

    public ClubEngagementInsightsService(ClubAuthorizationService authorizationService,
                                         ClubMembershipRepository membershipRepository,
                                         MongoTemplate mongoTemplate,
                                         UserRepository userRepository) {
        this.authorizationService = authorizationService;
        this.membershipRepository = membershipRepository;
        this.mongoTemplate = mongoTemplate;
        this.userRepository = userRepository;
    }

    public EngagementInsightsResponse getInsights(String userId, String clubId, int days) {
        authorizationService.requireAdminOrCoach(userId, clubId);
        int window = Math.max(1, Math.min(days, MAX_DAYS));
        LocalDateTime cutoff = LocalDateTime.now().minusDays(window);

        List<ClubMembership> activeMembers = membershipRepository.findByClubIdAndStatus(clubId, ClubMemberStatus.ACTIVE);
        if (activeMembers.isEmpty()) {
            return new EngagementInsightsResponse(List.of(), window, LocalDateTime.now());
        }

        List<String> memberIds = activeMembers.stream().map(ClubMembership::getUserId).toList();
        Map<String, User> userById = new HashMap<>();
        for (User u : userRepository.findDisplayInfoByIdIn(memberIds)) {
            userById.put(u.getId(), u);
        }

        // Comments + reactions: scan recent feed events for the club.
        Map<String, Integer> commentsByUser = new HashMap<>();
        Map<String, Integer> reactionsByUser = new HashMap<>();
        Map<String, LocalDateTime> lastActiveByUser = new HashMap<>();

        // Only comments and reactions are read: a feed event also carries completions, kudos,
        // photos and mentions, and the window spans up to 180 days of them.
        Query eventQuery = Query.query(Criteria.where("clubId").is(clubId).and("createdAt").gt(cutoff));
        eventQuery.fields().include("comments", "reactions");
        List<ClubFeedEvent> recentEvents = mongoTemplate.find(eventQuery, ClubFeedEvent.class);
        for (ClubFeedEvent event : recentEvents) {
            // Comments / replies posted in window.
            if (event.getComments() != null) {
                for (ClubFeedEvent.CommentEntry c : event.getComments()) {
                    if (c.createdAt() != null && c.createdAt().isAfter(cutoff)) {
                        commentsByUser.merge(c.userId(), 1, Integer::sum);
                        bumpLastActive(lastActiveByUser, c.userId(), c.createdAt());
                    }
                    // Reactions on the comment.
                    if (c.reactions() != null) {
                        for (Set<String> users : c.reactions().values()) {
                            for (String uid : users) {
                                reactionsByUser.merge(uid, 1, Integer::sum);
                            }
                        }
                    }
                }
            }
            // Reactions on the event itself.
            if (event.getReactions() != null) {
                for (Set<String> users : event.getReactions().values()) {
                    for (String uid : users) {
                        reactionsByUser.merge(uid, 1, Integer::sum);
                    }
                }
            }
        }

        // Sessions completed within window for these members.
        Map<String, Integer> sessionsByUser = new HashMap<>();
        // Only userId + completedAt are read: projected query instead of whole session documents
        // (exclusive bounds, like the derived "Between" it replaces).
        Query sessionQuery = Query.query(Criteria.where("userId").in(memberIds)
                .and("completedAt").gt(cutoff).lt(LocalDateTime.now()));
        sessionQuery.fields().include("userId", "completedAt");
        List<CompletedSession> recentSessions = mongoTemplate.find(sessionQuery, CompletedSession.class);
        for (CompletedSession s : recentSessions) {
            sessionsByUser.merge(s.getUserId(), 1, Integer::sum);
            if (s.getCompletedAt() != null) {
                bumpLastActive(lastActiveByUser, s.getUserId(), s.getCompletedAt());
            }
        }

        List<MemberEngagement> rows = activeMembers.stream()
                .map(m -> {
                    User u = userById.get(m.getUserId());
                    String displayName = u != null && u.getDisplayName() != null
                            ? u.getDisplayName() : "Unknown";
                    String pic = u != null ? u.getProfilePicture() : null;
                    return new MemberEngagement(
                            m.getUserId(),
                            displayName,
                            pic,
                            m.getRole().name(),
                            commentsByUser.getOrDefault(m.getUserId(), 0),
                            reactionsByUser.getOrDefault(m.getUserId(), 0),
                            sessionsByUser.getOrDefault(m.getUserId(), 0),
                            lastActiveByUser.get(m.getUserId()));
                })
                .toList();

        return new EngagementInsightsResponse(rows, window, LocalDateTime.now());
    }

    private static void bumpLastActive(Map<String, LocalDateTime> map, String userId, LocalDateTime when) {
        LocalDateTime cur = map.get(userId);
        if (cur == null || when.isAfter(cur)) map.put(userId, when);
    }

    static int defaultDays() {
        return DEFAULT_DAYS;
    }
}
