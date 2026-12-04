package com.koval.trainingplannerbackend.training.metrics;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class PowerCurveServiceBestEffortsTest {

    private static CompletedSession session(String id, LocalDateTime at, Map<Integer, Double> curve) {
        CompletedSession s = new CompletedSession();
        s.setId(id);
        s.setTitle("Ride " + id);
        s.setCompletedAt(at);
        s.setPowerCurve(curve);
        return s;
    }

    @Test
    void bestEfforts_keepsTheSessionHoldingEachBest() {
        CompletedSession a = session("a", LocalDateTime.of(2026, 3, 1, 9, 0), Map.of(5, 900.0, 1200, 280.0));
        CompletedSession b = session("b", LocalDateTime.of(2026, 11, 22, 9, 0), Map.of(5, 850.0, 1200, 307.0));

        List<PowerRecord> records = PowerCurveService.bestEfforts(List.of(a, b), CompletedSession::getPowerCurve);

        assertThat(records).extracting(PowerRecord::durationSeconds).containsExactly(5, 1200);
        assertThat(records.get(0)).isEqualTo(new PowerRecord(5, 900.0, "a", "Ride a", LocalDate.of(2026, 3, 1)));
        assertThat(records.get(1)).isEqualTo(new PowerRecord(1200, 307.0, "b", "Ride b", LocalDate.of(2026, 11, 22)));
    }

    @Test
    void bestEfforts_onATieKeepsTheFirstListedSessionAndSkipsEmptyValues() {
        CompletedSession first = session("first", LocalDateTime.of(2026, 1, 1, 9, 0), Map.of(60, 500.0, 300, 0.0));
        CompletedSession second = session("second", null, Map.of(60, 500.0));

        List<PowerRecord> records = PowerCurveService.bestEfforts(List.of(first, second), CompletedSession::getPowerCurve);

        assertThat(records).singleElement().satisfies(r -> {
            assertThat(r.sessionId()).isEqualTo("first");
            assertThat(r.durationSeconds()).isEqualTo(60);
        });
    }

    @Test
    void bestEfforts_withoutAnyCurveReturnsEmpty() {
        assertThat(PowerCurveService.bestEfforts(List.of(session("x", null, null)), CompletedSession::getPowerCurve))
                .isEmpty();
    }
}
