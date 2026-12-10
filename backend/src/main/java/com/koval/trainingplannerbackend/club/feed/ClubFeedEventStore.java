package com.koval.trainingplannerbackend.club.feed;

import org.bson.Document;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.springframework.data.mongodb.core.query.Criteria.where;

/**
 * Targeted, atomic updates of the comments, reactions and photo enrichments embedded in a
 * {@link ClubFeedEvent}, so concurrent reactions/comments on the same event never overwrite each
 * other (no read-modify-save of the whole document).
 *
 * <p>Every filter carries the event's {@code clubId}. Reads used for authorization project only the
 * embedded entry they need: the returned {@link ClubFeedEvent}s are partial and must never be saved.
 * Embedded entry ids are stored as {@code _id} (Spring Data maps a nested {@code id} property there).
 * Emoji keys are used in field paths: callers validate them against the allowlist first.
 */
@Component
public class ClubFeedEventStore {

    private static final FindAndModifyOptions RETURN_NEW = FindAndModifyOptions.options().returnNew(true);

    private final MongoTemplate mongoTemplate;

    public ClubFeedEventStore(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    /** True when the event exists in this club. */
    public boolean exists(String clubId, String feedEventId) {
        return mongoTemplate.exists(new Query(inClub(clubId, feedEventId)), ClubFeedEvent.class);
    }

    /**
     * The event with only the matching comment loaded ({@code comments} is empty when the comment does
     * not exist); empty when the event does not exist in this club.
     */
    public Optional<ClubFeedEvent> findWithComment(String clubId, String feedEventId, String commentId) {
        Query query = new Query(inClub(clubId, feedEventId));
        query.fields().include("clubId").elemMatch("comments", where("_id").is(commentId));
        return Optional.ofNullable(mongoTemplate.findOne(query, ClubFeedEvent.class));
    }

    /** Like {@link #findWithComment} for a photo enrichment. */
    public Optional<ClubFeedEvent> findWithPhotoEnrichment(String clubId, String feedEventId, String enrichmentId) {
        Query query = new Query(inClub(clubId, feedEventId));
        query.fields().include("clubId").elemMatch("photoEnrichments", where("_id").is(enrichmentId));
        return Optional.ofNullable(mongoTemplate.findOne(query, ClubFeedEvent.class));
    }

    // --- Comments ---

    /**
     * Appends the comment. With a {@code parentCommentId}, only while that parent still exists.
     * False when nothing matched.
     */
    public boolean pushComment(String clubId, String feedEventId, String parentCommentId,
                               ClubFeedEvent.CommentEntry comment, LocalDateTime now) {
        Criteria criteria = inClub(clubId, feedEventId);
        if (parentCommentId != null) {
            criteria = criteria.and("comments._id").is(parentCommentId);
        }
        Update update = new Update().push("comments", comment).set("updatedAt", now);
        return mongoTemplate.updateFirst(new Query(criteria), update, ClubFeedEvent.class).getMatchedCount() > 0;
    }

    /**
     * Sets the comment's content and {@code updatedAt}. Like the former whole-entry rewrite, a legacy
     * comment stored without {@code reactions}/{@code mentions} gets them as empty. False when the
     * comment no longer exists.
     */
    public boolean editComment(String clubId, String feedEventId, String commentId, String content,
                               LocalDateTime now) {
        Query query = new Query(inClub(clubId, feedEventId).and("comments._id").is(commentId));
        Update update = new Update()
                .set("comments.$[c].content", content)
                .set("comments.$[c].updatedAt", now)
                .set("comments.$[r].reactions", new Document())
                .set("comments.$[m].mentions", List.of())
                .set("updatedAt", now)
                .filterArray(where("c._id").is(commentId))
                .filterArray(where("r._id").is(commentId).and("r.reactions").is(null))
                .filterArray(where("m._id").is(commentId).and("m.mentions").is(null));
        return mongoTemplate.updateFirst(query, update, ClubFeedEvent.class).getMatchedCount() > 0;
    }

    /** Removes the comment and, when {@code withReplies}, its replies. */
    public void pullComment(String clubId, String feedEventId, String commentId, boolean withReplies,
                            LocalDateTime now) {
        Document match = withReplies
                ? new Document("$or", List.of(new Document("_id", commentId), new Document("parentCommentId", commentId)))
                : new Document("_id", commentId);
        Update update = new Update().pull("comments", match).set("updatedAt", now);
        mongoTemplate.updateFirst(new Query(inClub(clubId, feedEventId)), update, ClubFeedEvent.class);
    }

    // --- Event reactions ---

    /**
     * Removes the user's reaction if present and returns the users left for that emoji (the emoji key
     * is dropped when none is left); empty when the user had not reacted (or the event is gone).
     */
    public Optional<Set<String>> removeEventReaction(String clubId, String feedEventId, String emoji,
                                                     String userId, LocalDateTime now) {
        String path = "reactions." + emoji;
        Query query = new Query(inClub(clubId, feedEventId).and(path).is(userId));
        query.fields().include(path);
        Update update = new Update().pull(path, userId).set("updatedAt", now);
        ClubFeedEvent updated = mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubFeedEvent.class);
        if (updated == null) return Optional.empty();
        Set<String> users = usersFor(updated.getReactions(), emoji);
        if (users.isEmpty()) {
            mongoTemplate.updateFirst(new Query(where("_id").is(feedEventId).and(path).size(0)),
                    new Update().unset(path), ClubFeedEvent.class);
        }
        return Optional.of(users);
    }

    /** Adds the user's reaction and returns the users for that emoji; empty when the event is gone. */
    public Optional<Set<String>> addEventReaction(String clubId, String feedEventId, String emoji,
                                                  String userId, LocalDateTime now) {
        String path = "reactions." + emoji;
        Query query = new Query(inClub(clubId, feedEventId));
        query.fields().include(path);
        Update update = new Update().addToSet(path, userId).set("updatedAt", now);
        ClubFeedEvent updated = mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubFeedEvent.class);
        return Optional.ofNullable(updated).map(e -> usersFor(e.getReactions(), emoji));
    }

    // --- Comment reactions ---

    /** {@link #removeEventReaction} for a comment's reactions. */
    public Optional<Set<String>> removeCommentReaction(String clubId, String feedEventId, String commentId,
                                                       String emoji, String userId, LocalDateTime now) {
        String reactionPath = "reactions." + emoji;
        Query query = new Query(inClub(clubId, feedEventId)
                .and("comments").elemMatch(where("_id").is(commentId).and(reactionPath).is(userId)));
        query.fields().elemMatch("comments", where("_id").is(commentId));
        Update update = commentUpdate(commentId, now).pull("comments.$[c]." + reactionPath, userId);
        ClubFeedEvent updated = mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubFeedEvent.class);
        if (updated == null) return Optional.empty();
        Set<String> users = commentUsersFor(updated, emoji);
        if (users.isEmpty()) {
            mongoTemplate.updateFirst(
                    new Query(where("_id").is(feedEventId)
                            .and("comments").elemMatch(where("_id").is(commentId).and(reactionPath).size(0))),
                    new Update().unset("comments.$." + reactionPath), ClubFeedEvent.class);
        }
        return Optional.of(users);
    }

    /** {@link #addEventReaction} for a comment's reactions; empty when the event or comment is gone. */
    public Optional<Set<String>> addCommentReaction(String clubId, String feedEventId, String commentId,
                                                    String emoji, String userId, LocalDateTime now) {
        String reactionPath = "reactions." + emoji;
        Query query = new Query(inClub(clubId, feedEventId).and("comments._id").is(commentId));
        query.fields().elemMatch("comments", where("_id").is(commentId));
        Update update = commentUpdate(commentId, now).addToSet("comments.$[c]." + reactionPath, userId);
        ClubFeedEvent updated = mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubFeedEvent.class);
        return Optional.ofNullable(updated).map(e -> commentUsersFor(e, emoji));
    }

    /**
     * Base update of a comment reaction toggle: bumps the event's {@code updatedAt} and, like the former
     * whole-entry rewrite, gives a legacy comment stored without {@code mentions} an empty list.
     */
    private static Update commentUpdate(String commentId, LocalDateTime now) {
        return new Update()
                .set("comments.$[m].mentions", List.of())
                .set("updatedAt", now)
                .filterArray(where("c._id").is(commentId))
                .filterArray(where("m._id").is(commentId).and("m.mentions").is(null));
    }

    // --- Session completions and kudos ---

    /**
     * Appends the completion unless the user already has one. Returns the event with only
     * {@code completions}, {@code kudosGivenBy} and {@code pinned} loaded; empty when the user was
     * already listed (or the event is gone).
     */
    public Optional<ClubFeedEvent> pushCompletion(String feedEventId, ClubFeedEvent.CompletionEntry entry,
                                                  LocalDateTime now) {
        Query query = new Query(where("_id").is(feedEventId).and("completions.userId").ne(entry.userId()));
        query.fields().include("clubId", "completions", "kudosGivenBy", "pinned");
        Update update = new Update().push("completions", entry).set("updatedAt", now);
        return Optional.ofNullable(mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubFeedEvent.class));
    }

    public void setPinned(String feedEventId, boolean pinned) {
        mongoTemplate.updateFirst(new Query(where("_id").is(feedEventId)),
                new Update().set("pinned", pinned), ClubFeedEvent.class);
    }

    /**
     * Appends kudos results and, when {@code giverId} is set, adds it to {@code kudosGivenBy}, without
     * rewriting the completions, comments and reactions other requests may be changing.
     */
    public void recordKudos(String feedEventId, List<ClubFeedEvent.KudosResult> results, String giverId) {
        if (results.isEmpty() && giverId == null) return;
        Update update = new Update();
        if (!results.isEmpty()) update.push("kudosResults").each(results.toArray());
        if (giverId != null) update.addToSet("kudosGivenBy", giverId);
        mongoTemplate.updateFirst(new Query(where("_id").is(feedEventId)), update, ClubFeedEvent.class);
    }

    // --- Photo enrichments ---

    /** Appends the enrichments; false when the event no longer exists in this club. */
    public boolean pushPhotoEnrichments(String clubId, String feedEventId,
                                        List<ClubFeedEvent.MediaEnrichment> enrichments, LocalDateTime now) {
        Update update = new Update().push("photoEnrichments").each(enrichments.toArray()).set("updatedAt", now);
        return mongoTemplate.updateFirst(new Query(inClub(clubId, feedEventId)), update, ClubFeedEvent.class)
                .getMatchedCount() > 0;
    }

    /** Removes one enrichment by id. */
    public void pullPhotoEnrichment(String clubId, String feedEventId, String enrichmentId, LocalDateTime now) {
        Update update = new Update().pull("photoEnrichments", new Document("_id", enrichmentId)).set("updatedAt", now);
        mongoTemplate.updateFirst(new Query(inClub(clubId, feedEventId)), update, ClubFeedEvent.class);
    }

    // --- helpers ---

    private static Criteria inClub(String clubId, String feedEventId) {
        return where("_id").is(feedEventId).and("clubId").is(clubId);
    }

    private static Set<String> usersFor(Map<String, Set<String>> reactions, String emoji) {
        return Optional.ofNullable(reactions).map(r -> r.get(emoji)).orElse(Set.of());
    }

    private static Set<String> commentUsersFor(ClubFeedEvent event, String emoji) {
        return event.getComments().stream().findFirst()
                .map(c -> usersFor(c.reactions() == null ? new HashMap<>() : c.reactions(), emoji))
                .orElse(Set.of());
    }
}
