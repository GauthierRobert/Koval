package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.nolio.NolioSportCatalog;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Inputs follow the API v2 realized-training shape (migration guide section 5.5). */
class NolioSessionImportMapperTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final NolioSportCatalog catalog = mock(NolioSportCatalog.class);
    private final NolioSessionImportMapper mapper = new NolioSessionImportMapper(catalog);
    private final User user = new User();

    private static JsonNode json(String raw) throws Exception {
        return JSON.readTree(raw.replace('\'', '"'));
    }

    @Test
    void guideExample_mapsQuantitiesDebriefAndLoad() throws Exception {
        when(catalog.toSportType(user, "spt_trail")).thenReturn(SportType.RUNNING);
        JsonNode training = json("""
                {'id': 'trn_9aK2xQ7bLm4Fw', 'name': 'Intervals 30/30', 'sport': 'spt_trail',
                 'user': 'usr_2HVKGglXTOhYy', 'date_start': '2026-06-07', 'hour_start': '10:30:00',
                 'duration': {'value': 3600, 'unit': 's'}, 'distance': {'value': 12, 'unit': 'km'},
                 'elevation_gain': {'value': 80, 'unit': 'm'},
                 'debrief': {'rpe': 8, 'feeling': 4, 'comment': 'Good legs.'},
                 'load': {'coggan': 72.5, 'foster': 480}, 'planned': 'ptrn_4Lq8vN2cXe7Rt'}
                """);

        CompletedSession session = mapper.map(user, training);

        assertEquals("trn_9aK2xQ7bLm4Fw", session.getNolioActivityId());
        assertEquals("Intervals 30/30", session.getTitle());
        assertEquals("RUNNING", session.getSportType());
        assertEquals(LocalDateTime.of(2026, 6, 7, 10, 30), session.getCompletedAt());
        assertEquals(3600, session.getTotalDurationSeconds());
        assertEquals(12_000.0, session.getTotalDistance());
        assertEquals(12_000.0 / 3600, session.getAvgSpeed(), 1e-9);
        assertEquals(8, session.getRpe());
        assertEquals(72.5, session.getTss());
    }

    @Test
    void restrictedRow_withNullMeasures_mapsWithoutData() throws Exception {
        JsonNode training = json("""
                {'id': 'trn_s', 'name': 'Strava ride', 'sport': 'spt_unknown', 'date_start': '2026-06-07',
                 'hour_start': null, 'duration': null, 'distance': null,
                 'restriction': {'code': 'connector_terms', 'source': 'strava'}}
                """);

        CompletedSession session = mapper.map(user, training);

        assertEquals("OTHER", session.getSportType());
        assertEquals(0, session.getTotalDurationSeconds());
        assertNull(session.getTotalDistance());
        assertEquals(LocalDateTime.of(2026, 6, 7, 0, 0), session.getCompletedAt());
    }

    @Test
    void applyUpdate_refreshesFields() throws Exception {
        when(catalog.toSportType(user, "spt_road")).thenReturn(SportType.CYCLING);
        CompletedSession existing = mapper.map(user, json("""
                {'id': 'trn_1', 'name': 'Old', 'sport': 'spt_road', 'date_start': '2026-06-07',
                 'duration': {'value': 600, 'unit': 's'}}
                """));
        CompletedSession fresh = mapper.map(user, json("""
                {'id': 'trn_1', 'name': 'New', 'sport': 'spt_road', 'date_start': '2026-06-07',
                 'duration': {'value': 1.5, 'unit': 'h'}, 'avg_power': 210}
                """));

        mapper.applyUpdate(existing, fresh);

        assertEquals("New", existing.getTitle());
        assertEquals(5400, existing.getTotalDurationSeconds());
        assertEquals(210.0, existing.getAvgPower());
    }
}
