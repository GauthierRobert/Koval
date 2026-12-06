package com.koval.trainingplannerbackend.training.analytics;

import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.training.analytics.dto.SavedChartRequest;
import com.koval.trainingplannerbackend.training.analytics.dto.SavedChartResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SavedChartServiceTest {

    private SavedChartRepository repository;
    private SavedChartService service;

    @BeforeEach
    void setUp() {
        repository = mock(SavedChartRepository.class);
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        service = new SavedChartService(repository);
    }

    @Test
    void create_givenScatter_keepsBothMetricsAndNormalisesSports() {
        SavedChartResponse saved = service.create("u1", new SavedChartRequest(" EF vs duration ",
                ExplorerChartType.SCATTER, "efficiencyFactor", "duration", List.of("cycling"), 365, null));

        assertEquals("EF vs duration", saved.name());
        assertEquals("duration", saved.xMetric());
        assertEquals(List.of("CYCLING"), saved.sports());
        assertEquals(RaceFilter.ALL, saved.raceFilter());
    }

    @Test
    void create_givenTrend_dropsTheXMetric() {
        SavedChartResponse saved = service.create("u1", new SavedChartRequest("TSS",
                ExplorerChartType.TREND, "tss", "duration", List.of(), 90, RaceFilter.WITHOUT_RACES));

        assertNull(saved.xMetric());
    }

    @Test
    void create_givenUnknownMetricOrSport_isRejected() {
        assertThrows(ValidationException.class, () -> service.create("u1", new SavedChartRequest("x",
                ExplorerChartType.TREND, "$where", null, List.of(), 90, null)));
        assertThrows(ValidationException.class, () -> service.create("u1", new SavedChartRequest("x",
                ExplorerChartType.SCATTER, "tss", null, List.of(), 90, null)));
        assertThrows(ValidationException.class, () -> service.create("u1", new SavedChartRequest("x",
                ExplorerChartType.TREND, "tss", null, List.of("CHESS"), 90, null)));
    }

    @Test
    void create_beyondTheLimit_isRejected() {
        when(repository.countByUserId("u1")).thenReturn((long) SavedChartService.MAX_CHARTS_PER_USER);

        assertThrows(ValidationException.class, () -> service.create("u1", new SavedChartRequest("x",
                ExplorerChartType.TREND, "tss", null, List.of(), 90, null)));
    }

    @Test
    void delete_someoneElsesChart_isNotFound() {
        SavedChart chart = new SavedChart();
        chart.setId("c1");
        chart.setUserId("owner");
        when(repository.findById("c1")).thenReturn(Optional.of(chart));

        assertThrows(ResourceNotFoundException.class, () -> service.delete("intruder", "c1"));
        verify(repository, never()).delete(any());

        service.delete("owner", "c1");
        verify(repository).delete(chart);
    }
}
