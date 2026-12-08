package com.koval.trainingplannerbackend.integration.activity;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * Tells a history import which of the activities it fetched are already stored, with one query on
 * the fetched ids (served by the unique provider-id index) instead of loading every id of the
 * user's history. The sessions read are projections: they are never saved.
 */
@Component
public class ImportedActivityLookup {

    private final MongoTemplate mongoTemplate;

    public ImportedActivityLookup(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    /**
     * The ids among {@code activityIds} that a session already holds for {@code provider}: those
     * of {@code userId}'s sessions, and those attached to any other account.
     */
    public ImportedIds find(String userId, ActivityProvider provider, Collection<String> activityIds) {
        List<String> ids = activityIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) return new ImportedIds(Set.of(), Set.of());

        String field = fieldOf(provider);
        Query query = new Query(Criteria.where(field).in(ids));
        query.fields().include("userId").include(field);

        Set<String> mine = new HashSet<>();
        Set<String> otherAccounts = new HashSet<>();
        for (CompletedSession session : mongoTemplate.find(query, CompletedSession.class)) {
            String id = provider.idOf(session);
            if (id == null) continue;
            if (userId.equals(session.getUserId())) {
                mine.add(id);
            } else {
                otherAccounts.add(id);
            }
        }
        return new ImportedIds(mine, otherAccounts);
    }

    /** The {@link CompletedSession} field holding {@code provider}'s activity id. */
    static String fieldOf(ActivityProvider provider) {
        return switch (provider) {
            case STRAVA -> "stravaActivityId";
            case GARMIN -> "garminActivityId";
            case ZWIFT -> "zwiftActivityId";
            case NOLIO -> "nolioActivityId";
            case POLAR -> "polarActivityId";
            case SUUNTO -> "suuntoActivityId";
            case COROS -> "corosActivityId";
            case WAHOO -> "wahooActivityId";
        };
    }

    /**
     * @param mine          ids already in the user's history
     * @param otherAccounts ids attached to another account's session (provider ids are globally unique)
     */
    public record ImportedIds(Set<String> mine, Set<String> otherAccounts) {}
}
