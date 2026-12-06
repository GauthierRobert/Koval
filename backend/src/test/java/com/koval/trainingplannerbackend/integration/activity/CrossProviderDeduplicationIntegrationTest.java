package com.koval.trainingplannerbackend.integration.activity;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.config.MongoIndexInitializer;
import com.koval.trainingplannerbackend.integration.nolio.webhook.NolioActivityIngestService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** An activity synced to several connected apps is stored once, with every provider id attached. */
class CrossProviderDeduplicationIntegrationTest extends BaseIntegrationTest {

    private static final LocalDateTime START = LocalDateTime.of(2026, 12, 1, 7, 0);

    @Autowired
    private ActivityImporter importer;
    @Autowired
    private CompletedSessionRepository sessionRepository;
    @Autowired
    private NolioActivityIngestService nolioIngestService;
    @Autowired
    private MongoIndexInitializer indexInitializer;

    @BeforeEach
    void createIndexes() {
        indexInitializer.ensureIndexes();
    }

    private CompletedSession existingStravaRide() {
        CompletedSession session = session(START, "CYCLING", 3600);
        session.setUserId("u1");
        session.setStravaActivityId("strava-1");
        session.setAvgHR(140);
        return sessionRepository.save(session);
    }

    private static CompletedSession session(LocalDateTime start, String sport, int durationSeconds) {
        CompletedSession session = new CompletedSession();
        session.setTitle("Ride");
        session.setCompletedAt(start);
        session.setSportType(sport);
        session.setTotalDurationSeconds(durationSeconds);
        return session;
    }

    private static CompletedSession garminRide(LocalDateTime start, String sport, int durationSeconds, String garminId) {
        CompletedSession session = session(start, sport, durationSeconds);
        session.setGarminActivityId(garminId);
        session.setAvgPower(210);
        return session;
    }

    @Test
    void overlappingActivityFromAnotherApp_isMergedIntoTheExistingSession() {
        CompletedSession strava = existingStravaRide();

        ActivityImporter.Outcome outcome = importer.saveOrMerge("u1",
                garminRide(START.plusSeconds(70), "CYCLING", 3650, "garmin-1"), ActivityProvider.GARMIN, true);

        assertThat(outcome.merged()).isTrue();
        assertThat(outcome.session().getId()).isEqualTo(strava.getId());
        List<CompletedSession> all = sessionRepository.findAll();
        assertThat(all).hasSize(1);
        CompletedSession merged = all.getFirst();
        assertThat(merged.getStravaActivityId()).isEqualTo("strava-1");
        assertThat(merged.getGarminActivityId()).isEqualTo("garmin-1");
        assertThat(merged.getAvgPower()).isEqualTo(210); // filled from the Garmin copy
        assertThat(merged.getAvgHR()).isEqualTo(140);    // Strava value kept
    }

    @Test
    void differentSport_tooFarApart_orVeryDifferentDuration_isNotMerged() {
        existingStravaRide();

        assertThat(importer.saveOrMerge("u1", garminRide(START, "RUNNING", 3600, "g-run"),
                ActivityProvider.GARMIN, false).merged()).isFalse();
        assertThat(importer.saveOrMerge("u1", garminRide(START.plusMinutes(5), "CYCLING", 3600, "g-late"),
                ActivityProvider.GARMIN, false).merged()).isFalse();
        assertThat(importer.saveOrMerge("u1", garminRide(START, "CYCLING", 1200, "g-short"),
                ActivityProvider.GARMIN, false).merged()).isFalse();

        assertThat(sessionRepository.findAll()).hasSize(4);
    }

    @Test
    void sessionRecordedInKoval_orFromTheSameApp_isNeverAMergeTarget() {
        CompletedSession recorded = session(START, "CYCLING", 3600);
        recorded.setUserId("u1");
        sessionRepository.save(recorded);
        CompletedSession otherGarmin = garminRide(START, "CYCLING", 3600, "garmin-A");
        otherGarmin.setUserId("u1");
        sessionRepository.save(otherGarmin);

        assertThat(importer.saveOrMerge("u1", garminRide(START, "CYCLING", 3600, "garmin-B"),
                ActivityProvider.GARMIN, false).merged()).isFalse();
        assertThat(sessionRepository.findAll()).hasSize(3);
    }

    @Test
    void anotherUsersSession_isNeverMerged() {
        existingStravaRide();

        assertThat(importer.saveOrMerge("u2", garminRide(START, "CYCLING", 3600, "garmin-1"),
                ActivityProvider.GARMIN, false).merged()).isFalse();
    }

    @Test
    void providerIdAlreadyHeldByAnotherSession_keepsTheUniqueIndexGuarantee() {
        existingStravaRide();
        CompletedSession elsewhere = garminRide(START.minusDays(3), "CYCLING", 3600, "garmin-1");
        elsewhere.setUserId("u9");
        sessionRepository.save(elsewhere);

        assertThatThrownBy(() -> importer.saveOrMerge("u1", garminRide(START, "CYCLING", 3600, "garmin-1"),
                ActivityProvider.GARMIN, false)).isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    void nolioActivity_isMergedIntoAGarminSession() {
        CompletedSession garmin = garminRide(START, "CYCLING", 3600, "garmin-1");
        garmin.setUserId("u1");
        sessionRepository.save(garmin);
        User user = new User();
        user.setId("u1");
        CompletedSession nolio = session(START.plusSeconds(30), "CYCLING", 3590);
        nolio.setNolioActivityId("trn_1");

        nolioIngestService.ingest(user, nolio);

        List<CompletedSession> all = sessionRepository.findAll();
        assertThat(all).hasSize(1);
        assertThat(all.getFirst().getNolioActivityId()).isEqualTo("trn_1");
        assertThat(all.getFirst().getGarminActivityId()).isEqualTo("garmin-1");
    }

    @Test
    void similarDuration_toleratesTwoMinutesOrTenPercent() {
        assertThat(CrossProviderDeduplicationService.similarDuration(3600, 3700)).isTrue();
        assertThat(CrossProviderDeduplicationService.similarDuration(3600, 3950)).isTrue();
        assertThat(CrossProviderDeduplicationService.similarDuration(3600, 4100)).isFalse();
        assertThat(CrossProviderDeduplicationService.similarDuration(600, 700)).isTrue();
        assertThat(CrossProviderDeduplicationService.similarDuration(600, 800)).isFalse();
        assertThat(CrossProviderDeduplicationService.similarDuration(0, 800)).isTrue();
    }
}
