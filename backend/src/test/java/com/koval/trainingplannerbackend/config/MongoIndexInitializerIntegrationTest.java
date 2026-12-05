package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.mongodb.core.index.IndexInfo;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

class MongoIndexInitializerIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private MongoIndexInitializer initializer;

    @Test
    void ensureIndexes_givenEmptyDatabase_createsDeclaredIndexes() {
        int failures = initializer.ensureIndexes();

        assertThat(failures).isZero();
        assertThat(indexNames("club_training_sessions"))
                .contains("participant_linked_idx", "clubId_scheduledAt_idx");
        IndexInfo codeHash = index("oauth_authorization_codes", "codeHash");
        assertThat(codeHash.isUnique()).isTrue();
        assertThat(index("oauth_authorization_codes", "expiresAt").getExpireAfter()).isPresent();
        assertThat(indexNames("trainings")).contains("createdBy");
    }

    @Test
    void ensureIndexes_givenDuplicateDataForUniqueIndex_logsAndContinues() {
        mongoTemplate.getCollection("invite_codes").insertMany(List.of(
                new Document("code", "DUPLICATE"),
                new Document("code", "DUPLICATE")));

        int[] failures = new int[1];
        assertThatCode(() -> failures[0] = initializer.ensureIndexes()).doesNotThrowAnyException();

        assertThat(failures[0]).isGreaterThanOrEqualTo(1);
        assertThat(indexNames("invite_codes")).doesNotContain("code");
        // Other collections are still indexed despite the failure.
        assertThat(indexNames("club_training_sessions")).contains("clubId_scheduledAt_idx");
    }

    @Test
    void id_isAStableFingerprintOfTheDeclaredIndexes() {
        String id = initializer.id();

        assertThat(id).matches("mongo-indexes:[0-9a-f]{16}").isEqualTo(initializer.id());
        assertThat(MongoIndexInitializer.fingerprint(java.util.Set.of("a|{}|{}")))
                .isNotEqualTo(MongoIndexInitializer.fingerprint(java.util.Set.of("b|{}|{}")));
    }

    private List<String> indexNames(String collection) {
        return mongoTemplate.indexOps(collection).getIndexInfo().stream().map(IndexInfo::getName).toList();
    }

    private IndexInfo index(String collection, String name) {
        return mongoTemplate.indexOps(collection).getIndexInfo().stream()
                .filter(i -> i.getName().equals(name))
                .findFirst()
                .orElseThrow(() -> new AssertionError("Missing index " + name + " on " + collection));
    }
}
