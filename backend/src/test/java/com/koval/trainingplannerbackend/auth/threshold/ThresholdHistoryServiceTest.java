package com.koval.trainingplannerbackend.auth.threshold;

import com.koval.trainingplannerbackend.auth.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ThresholdHistoryServiceTest {

    @Mock
    private ThresholdHistoryRepository repository;

    private ThresholdHistoryService service;

    @BeforeEach
    void setUp() {
        service = new ThresholdHistoryService(repository);
    }

    private static User user(Integer ftp, Integer lthr) {
        User u = new User();
        u.setId("u1");
        u.setFtp(ftp);
        u.setLthr(lthr);
        u.setCreatedAt(LocalDateTime.of(2025, 1, 10, 8, 0));
        return u;
    }

    private static ThresholdHistoryEntry entry(ThresholdType type, Integer value, LocalDate from) {
        return new ThresholdHistoryEntry("u1", type, value, from, ThresholdSource.ATHLETE, "u1");
    }

    @SuppressWarnings("unchecked")
    private List<ThresholdHistoryEntry> savedEntries() {
        ArgumentCaptor<List<ThresholdHistoryEntry>> captor = ArgumentCaptor.forClass(List.class);
        verify(repository).saveAll(captor.capture());
        return captor.getValue();
    }

    @Test
    void recordChanges_firstChange_recordsBaselineThenNewValue() {
        when(repository.findByUserIdOrderByEffectiveFromAscRecordedAtAsc("u1")).thenReturn(List.of());
        User u = user(250, null);
        Map<ThresholdType, Integer> before = ThresholdType.snapshotOf(u);
        u.setFtp(270);

        Set<ThresholdType> changed = service.recordChanges(u, before, ThresholdSource.ATHLETE, "u1");

        assertEquals(Set.of(ThresholdType.FTP), changed);
        List<ThresholdHistoryEntry> saved = savedEntries();
        assertEquals(2, saved.size());
        assertEquals(ThresholdSource.BASELINE, saved.get(0).getSource());
        assertEquals(250, saved.get(0).getValue());
        assertEquals(LocalDate.of(2025, 1, 10), saved.get(0).getEffectiveFrom());
        assertEquals(270, saved.get(1).getValue());
        assertEquals(LocalDate.now(), saved.get(1).getEffectiveFrom());
    }

    @Test
    void recordChanges_knownThreshold_appendsOnlyTheChange() {
        when(repository.findByUserIdOrderByEffectiveFromAscRecordedAtAsc("u1"))
                .thenReturn(List.of(entry(ThresholdType.LTHR, 165, LocalDate.of(2025, 2, 1))));
        User u = user(null, 165);
        Map<ThresholdType, Integer> before = ThresholdType.snapshotOf(u);
        u.setLthr(170);

        service.recordChanges(u, before, ThresholdSource.TEST, "coach1");

        List<ThresholdHistoryEntry> saved = savedEntries();
        assertEquals(1, saved.size());
        assertEquals(170, saved.getFirst().getValue());
        assertEquals("coach1", saved.getFirst().getChangedBy());
        assertEquals(ThresholdSource.TEST, saved.getFirst().getSource());
    }

    @Test
    void recordChanges_nothingChanged_writesNothing() {
        User u = user(250, 170);

        assertTrue(service.recordChanges(u, ThresholdType.snapshotOf(u), ThresholdSource.ATHLETE, "u1").isEmpty());
        verify(repository, never()).saveAll(any());
    }

    @Test
    void seedBaseline_skipsUsersWithHistory() {
        when(repository.existsByUserId("u1")).thenReturn(true);

        assertEquals(0, service.seedBaseline(user(250, 170)));
        verify(repository, never()).saveAll(any());
    }

    @Test
    void seedBaseline_recordsEveryCurrentValue() {
        when(repository.existsByUserId("u1")).thenReturn(false);

        assertEquals(2, service.seedBaseline(user(250, 170)));
        assertTrue(savedEntries().stream().allMatch(e -> e.getSource() == ThresholdSource.BASELINE));
    }

    @Test
    void thresholdsAt_usesTheValueValidOnTheDate() {
        User u = user(300, null);
        when(repository.findByUserIdOrderByEffectiveFromAscRecordedAtAsc("u1")).thenReturn(List.of(
                entry(ThresholdType.FTP, 250, LocalDate.of(2025, 1, 1)),
                entry(ThresholdType.FTP, 280, LocalDate.of(2025, 6, 1)),
                entry(ThresholdType.FTP, 300, LocalDate.of(2025, 11, 1))));

        ThresholdTimeline timeline = service.timeline(u);

        assertEquals(250, timeline.at(LocalDate.of(2025, 3, 15)).ftp());
        assertEquals(280, timeline.at(LocalDate.of(2025, 6, 1)).ftp(), "Effective from its first day");
        assertEquals(300, timeline.at(LocalDate.of(2026, 1, 1)).ftp());
        assertEquals(250, timeline.at(LocalDate.of(2024, 5, 1)).ftp(), "Before history: earliest known value");
    }

    @Test
    void thresholdsAt_withoutHistory_fallsBackToCurrentValues() {
        User u = user(260, 172);
        u.setMaxHr(190);
        when(repository.findByUserIdOrderByEffectiveFromAscRecordedAtAsc("u1")).thenReturn(List.of());

        ThresholdSnapshot snapshot = service.thresholdsAt(u, LocalDate.of(2024, 1, 1));

        assertEquals(260, snapshot.ftp());
        assertEquals(172, snapshot.lthr());
        assertEquals(190, snapshot.maxHr());
    }

    @Test
    void thresholdsAt_clearedValue_isNullFromThatDate() {
        User u = user(null, null);
        when(repository.findByUserIdOrderByEffectiveFromAscRecordedAtAsc("u1")).thenReturn(List.of(
                entry(ThresholdType.FTP, 250, LocalDate.of(2025, 1, 1)),
                entry(ThresholdType.FTP, null, LocalDate.of(2025, 6, 1))));

        ThresholdTimeline timeline = service.timeline(u);

        assertEquals(250, timeline.at(LocalDate.of(2025, 5, 31)).ftp());
        assertNull(timeline.at(LocalDate.of(2025, 7, 1)).ftp());
    }
}
