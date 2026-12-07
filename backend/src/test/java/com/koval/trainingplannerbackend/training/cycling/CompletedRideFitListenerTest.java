package com.koval.trainingplannerbackend.training.cycling;

import com.koval.trainingplannerbackend.club.feed.SessionCompletedEvent;
import com.koval.trainingplannerbackend.integration.strava.FitFileBuilder;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import com.koval.trainingplannerbackend.training.metrics.SessionPowerCurveBackfill;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CompletedRideFitListenerTest {

    private final MongoTemplate mongoTemplate = mock(MongoTemplate.class);
    private final FitFileStore fitFileStore = mock(FitFileStore.class);
    private CompletedRideFitListener listener;
    private CompletedSession stored;

    @BeforeEach
    void setUp() {
        listener = new CompletedRideFitListener(
                new SessionPowerCurveBackfill(mongoTemplate, fitFileStore),
                new RideProfileBackfill(mongoTemplate, fitFileStore),
                mongoTemplate, fitFileStore);
        stored = ride();
        when(mongoTemplate.findOne(any(Query.class), eq(CompletedSession.class))).thenReturn(stored);
    }

    private static CompletedSession ride() {
        CompletedSession s = new CompletedSession();
        s.setId("s1");
        s.setSportType("CYCLING");
        s.setFitFileId("507f1f77bcf86cd799439011");
        return s;
    }

    private static byte[] rideFit() {
        int n = 1200;
        List<Integer> time = new ArrayList<>(n);
        List<Integer> watts = new ArrayList<>(n);
        List<Integer> hr = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            time.add(i);
            watts.add(180 + (i % 60));
            hr.add(130 + (i % 20));
        }
        Map<String, List<? extends Number>> streams = new HashMap<>();
        streams.put("time", time);
        streams.put("watts", watts);
        streams.put("heartrate", hr);
        return new FitFileBuilder().buildFromStreams(streams, "CYCLING", LocalDateTime.of(2026, 6, 1, 7, 0),
                n, n, 210, 140, 90, 9);
    }

    private List<String> updatedFields() {
        ArgumentCaptor<Update> updates = ArgumentCaptor.forClass(Update.class);
        verify(mongoTemplate, org.mockito.Mockito.atLeast(0))
                .updateFirst(any(Query.class), updates.capture(), eq(CompletedSession.class));
        return updates.getAllValues().stream()
                .map(u -> u.getUpdateObject().get("$set", org.bson.Document.class).keySet().iterator().next())
                .toList();
    }

    @Test
    void newRide_loadsAndDownloadsOnce_andStoresCurveAndProfile() {
        when(fitFileStore.read(any())).thenReturn(Optional.of(rideFit()));

        listener.onSessionCompleted(new SessionCompletedEvent(ride(), false));

        verify(mongoTemplate, times(1)).findOne(any(Query.class), eq(CompletedSession.class));
        verify(fitFileStore, times(1)).read(any());
        assertThat(updatedFields()).containsExactly("powerCurve", "rideProfile");
    }

    @Test
    void curveWriteFailure_doesNotPreventTheProfile() {
        when(fitFileStore.read(any())).thenReturn(Optional.of(rideFit()));
        when(mongoTemplate.updateFirst(any(Query.class),
                argThat((Update u) -> u.getUpdateObject().get("$set", org.bson.Document.class).containsKey("powerCurve")), eq(CompletedSession.class)))
                .thenThrow(new IllegalStateException("write failed"));

        listener.onSessionCompleted(new SessionCompletedEvent(ride(), false));

        assertThat(updatedFields()).containsExactly("powerCurve", "rideProfile");
    }

    @Test
    void fitReadFailure_isReportedToBothAndReadOnce() {
        when(fitFileStore.read(any())).thenThrow(new IllegalStateException("gcs down"));

        listener.onSessionCompleted(new SessionCompletedEvent(ride(), false));

        verify(fitFileStore, times(1)).read(any());
        assertThat(updatedFields()).isEmpty();
    }

    @Test
    void loadFailure_isIsolated() {
        when(mongoTemplate.findOne(any(Query.class), eq(CompletedSession.class)))
                .thenThrow(new IllegalStateException("mongo down"));

        listener.onSessionCompleted(new SessionCompletedEvent(ride(), false));

        verify(fitFileStore, never()).read(any());
    }

    @Test
    void curveAlreadyStored_onlyComputesTheProfile() {
        CompletedSession saved = ride();
        saved.setPowerCurve(Map.of(1, 300.0));
        stored.setPowerCurve(Map.of(1, 300.0));
        when(fitFileStore.read(any())).thenReturn(Optional.of(rideFit()));

        listener.onSessionCompleted(new SessionCompletedEvent(saved, false));

        assertThat(updatedFields()).containsExactly("rideProfile");
    }

    @Test
    void notARide_doesNothing() {
        CompletedSession run = ride();
        run.setSportType("RUNNING");

        listener.onSessionCompleted(new SessionCompletedEvent(run, false));

        verify(mongoTemplate, never()).findOne(any(Query.class), eq(CompletedSession.class));
        verify(fitFileStore, never()).read(any());
    }
}
