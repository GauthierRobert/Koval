package com.koval.trainingplannerbackend.training.cycling;

import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** {@link RideProfileService#loadRides} must equal {@link RideProfileService#load} keeping the rides. */
class RideProfileServiceLoadRidesTest {

    private static CompletedSession session(String id, String sport, boolean fit) {
        CompletedSession s = new CompletedSession();
        s.setId(id);
        s.setSportType(sport);
        s.setCompletedAt(LocalDateTime.of(2026, 3, 1, 9, 0).plusDays(id.hashCode() % 7));
        if (fit) s.setFitFileId("fit-" + id);
        return s;
    }

    @Test
    @SuppressWarnings("unchecked")
    void loadRides_matchesLoadFilteredToRides() {
        CompletedSessionRepository repository = mock(CompletedSessionRepository.class);
        RideProfileBackfill backfill = mock(RideProfileBackfill.class);
        RideProfileService service = new RideProfileService(repository, backfill);

        CompletedSession undated = session("undated", "CYCLING", true);
        undated.setCompletedAt(null);
        List<CompletedSession> all = List.of(
                session("r1", "CYCLING", true), session("run", "RUNNING", true), session("r2", null, true),
                session("r3", "Cycling", false), session("swim", "SWIMMING", false), undated);
        when(repository.findAnalyticsInputs(anyString(), any(), any())).thenReturn(all);
        // What the query returns: the same predicate as RideProfileService.isCycling, same order.
        when(repository.findCyclingAnalyticsInputs(anyString(), any(), any()))
                .thenReturn(all.stream().filter(RideProfileService::isCycling).toList());

        LocalDate from = LocalDate.of(2026, 1, 1);
        LocalDate to = LocalDate.of(2026, 6, 30);
        RideProfileService.AnalyticsInputs everything = service.load("u", from, to);
        RideProfileService.AnalyticsInputs rides = service.loadRides("u", from, to);

        assertThat(rides.sessions())
                .containsExactlyElementsOf(everything.sessions().stream().filter(RideProfileService::isCycling).toList());
        assertThat(rides.pendingRides()).isEqualTo(everything.pendingRides()).isEqualTo(2);
        ArgumentCaptor<Collection<String>> queued = ArgumentCaptor.forClass(Collection.class);
        verify(backfill, times(2)).computeMissing(queued.capture());
        assertThat(queued.getAllValues().get(1)).isEqualTo(queued.getAllValues().get(0));
        verify(repository).findCyclingAnalyticsInputs("u", from.atStartOfDay(), to.plusDays(1).atStartOfDay());
    }
}
