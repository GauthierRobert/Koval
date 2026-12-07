package com.koval.trainingplannerbackend.training.metrics;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.mongodb.core.MongoTemplate;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** {@link PowerCurveService#getBestPowerCurves} must equal two {@link PowerCurveService#getBestPowerCurve} calls. */
class PowerCurveServiceSplitTest {

    private static final LocalDate FROM = LocalDate.of(2026, 1, 1);
    private static final LocalDate SPLIT = LocalDate.of(2026, 1, 15);
    private static final LocalDate TO = LocalDate.of(2026, 1, 31);

    private final CompletedSessionRepository repository = mock(CompletedSessionRepository.class);
    private final SessionPowerCurveBackfill backfill = mock(SessionPowerCurveBackfill.class);
    private PowerCurveService service;

    private final List<CompletedSession> stored = List.of(
            session("a", LocalDateTime.of(2026, 1, 1, 0, 0), Map.of(5, 900.0, 60, 500.0, 1200, 280.0)),
            session("b", LocalDateTime.of(2026, 1, 15, 23, 59, 59), Map.of(5, 950.0, 300, 0.0)),
            session("c", LocalDateTime.of(2026, 1, 16, 0, 0), Map.of(5, 850.0, 1200, 307.0)),
            session("d", LocalDateTime.of(2026, 1, 31, 18, 0), Map.of(60, 520.0, 3600, 250.0)),
            session("m1", LocalDateTime.of(2026, 1, 3, 9, 0), null),
            session("m2", LocalDateTime.of(2026, 1, 20, 9, 0), null),
            session("m3", LocalDateTime.of(2026, 1, 21, 9, 0), null));

    private static CompletedSession session(String id, LocalDateTime at, Map<Integer, Double> curve) {
        CompletedSession s = new CompletedSession();
        s.setId(id);
        s.setCompletedAt(at);
        s.setPowerCurve(curve);
        if (curve == null) s.setFitFileId("fit-" + id);
        return s;
    }

    @BeforeEach
    void setUp() {
        service = new PowerCurveService(repository, backfill, mock(MongoTemplate.class));
        // [from, to) on completedAt, like the repository query.
        when(repository.findPowerCurveInputs(anyString(), any(), any())).thenAnswer(inv -> {
            LocalDateTime from = inv.getArgument(1);
            LocalDateTime to = inv.getArgument(2);
            return stored.stream()
                    .filter(s -> !s.getCompletedAt().isBefore(from) && s.getCompletedAt().isBefore(to))
                    .toList();
        });
    }

    @Test
    @SuppressWarnings("unchecked")
    void splitCurves_matchTwoRangeQueries_andQueueEachHalfSeparately() {
        Map<Integer, Double> first = service.getBestPowerCurve("u", FROM, SPLIT);
        Map<Integer, Double> second = service.getBestPowerCurve("u", SPLIT.plusDays(1), TO);
        ArgumentCaptor<Collection<String>> twoCalls = ArgumentCaptor.forClass(Collection.class);
        verify(backfill, times(2)).computeMissing(twoCalls.capture());

        PowerCurveService.SplitPowerCurves split = service.getBestPowerCurves("u", FROM, SPLIT, TO);

        assertThat(split.first()).containsExactlyEntriesOf(first);
        assertThat(split.second()).containsExactlyEntriesOf(second);
        ArgumentCaptor<Collection<String>> all = ArgumentCaptor.forClass(Collection.class);
        verify(backfill, times(4)).computeMissing(all.capture());
        assertThat(all.getAllValues().subList(2, 4)).containsExactlyElementsOf(twoCalls.getAllValues());
        assertThat(twoCalls.getAllValues()).containsExactly(List.of("m1"), List.of("m2", "m3"));
        verify(repository, times(3)).findPowerCurveInputs(anyString(), any(), any());
    }
}
