package com.koval.trainingplannerbackend.club.session;

import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.ArrayOperators;
import org.springframework.data.mongodb.core.aggregation.ComparisonOperators;
import org.springframework.data.mongodb.core.aggregation.ConditionalOperators;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.springframework.data.mongodb.core.query.Criteria.where;

/**
 * Atomic, conditional updates of a session's participant list and waiting list.
 *
 * <p>Each method is a single {@code findAndModify} whose filter encodes the business precondition
 * (capacity left, user not already registered, ...), so concurrent joins/cancels can neither
 * exceed {@code maxParticipants} nor double-register a user. A {@code null} return means the
 * precondition no longer held at write time; callers re-read and decide.
 */
@Component
public class SessionParticipantStore {

    private static final FindAndModifyOptions RETURN_NEW = FindAndModifyOptions.options().returnNew(true);

    private final MongoTemplate mongoTemplate;

    public SessionParticipantStore(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    public Optional<ClubTrainingSession> findById(String sessionId) {
        return Optional.ofNullable(mongoTemplate.findById(sessionId, ClubTrainingSession.class));
    }

    /** Adds the user as participant iff the session is open, has capacity and the user is not yet registered. */
    public ClubTrainingSession tryAddParticipant(String sessionId, String userId) {
        Query query = withoutGpxData(new Query(notRegistered(sessionId, userId).andOperator(hasCapacity())));
        Update update = new Update().addToSet("participantIds", userId);
        return mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubTrainingSession.class);
    }

    /** Appends the user to the waiting list iff the session is open, full and the user is not yet registered. */
    public ClubTrainingSession tryAddToWaitingList(String sessionId, String userId, LocalDateTime joinedAt) {
        Query query = withoutGpxData(new Query(notRegistered(sessionId, userId).andOperator(isFull())));
        Update update = new Update().push("waitingList", new WaitingListEntry(userId, joinedAt));
        return mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubTrainingSession.class);
    }

    /** Removes the user from the participants; {@code null} if they were not a participant. */
    public ClubTrainingSession removeParticipant(String sessionId, String userId) {
        Query query = withoutGpxData(new Query(where("_id").is(sessionId).and("participantIds").is(userId)));
        Update update = new Update().pull("participantIds", userId);
        return mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubTrainingSession.class);
    }

    /** Removes the user's waiting-list entry (no-op if absent); {@code null} if the session is gone. */
    public ClubTrainingSession removeFromWaitingList(String sessionId, String userId) {
        Query query = withoutGpxData(new Query(where("_id").is(sessionId)));
        Update update = new Update().pull("waitingList", new org.bson.Document("userId", userId));
        return mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubTrainingSession.class);
    }

    /**
     * Moves the head of the waiting list into the participants iff that user is still first in line
     * and a spot is free. {@code null} when the waiting list head changed or the session is full.
     */
    public ClubTrainingSession tryPromoteHead(String sessionId, String expectedHeadUserId) {
        Query query = withoutGpxData(new Query(where("_id").is(sessionId)
                .and("waitingList.0.userId").is(expectedHeadUserId)
                .andOperator(hasCapacity())));
        Update update = new Update()
                .pop("waitingList", Update.Position.FIRST)
                .addToSet("participantIds", expectedHeadUserId);
        return mongoTemplate.findAndModify(query, update, RETURN_NEW, ClubTrainingSession.class);
    }

    /**
     * The returned sessions are only read (responses, events, notifications; {@code gpxData} is
     * {@code @JsonIgnore}d): don't send the GPX bytes back. Never save these results.
     */
    private static Query withoutGpxData(Query query) {
        query.fields().exclude("gpxData");
        return query;
    }

    private static Criteria notRegistered(String sessionId, String userId) {
        return where("_id").is(sessionId)
                .and("cancelled").ne(true)
                .and("participantIds").ne(userId)
                .and("waitingList.userId").ne(userId);
    }

    /** Mirrors {@link ClubTrainingSession#isFull()} negated: no limit (null / ≤ 0) or fewer participants than the limit. */
    private static Criteria hasCapacity() {
        return new Criteria().orOperator(
                where("maxParticipants").is(null),
                where("maxParticipants").lte(0),
                Criteria.expr(ComparisonOperators.valueOf(participantCount()).lessThan("maxParticipants")));
    }

    /** Mirrors {@link ClubTrainingSession#isFull()}. */
    private static Criteria isFull() {
        return new Criteria().andOperator(
                where("maxParticipants").gt(0),
                Criteria.expr(ComparisonOperators.valueOf(participantCount()).greaterThanEqualTo("maxParticipants")));
    }

    private static ArrayOperators.Size participantCount() {
        return ArrayOperators.Size.lengthOfArray(
                ConditionalOperators.ifNull("participantIds").then(List.of()));
    }
}
