package com.koval.trainingplannerbackend.training.history;

import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.CoachService;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import com.koval.trainingplannerbackend.training.metrics.NormalizedSpeedService;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.util.Optional;
import java.util.OptionalDouble;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SessionFitFileServiceTest {

    private static final byte[] FIT = {1, 2, 3};

    private CompletedSessionRepository repository;
    private FitFileStore fitFileStore;
    private NormalizedSpeedService normalizedSpeedService;
    private SessionFitFileService service;

    @BeforeEach
    void setUp() {
        repository = mock(CompletedSessionRepository.class);
        fitFileStore = mock(FitFileStore.class);
        normalizedSpeedService = mock(NormalizedSpeedService.class);
        UserRepository userRepository = mock(UserRepository.class);
        when(userRepository.findById(any())).thenReturn(Optional.empty());
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        service = new SessionFitFileService(repository, fitFileStore, mock(AnalyticsService.class),
                normalizedSpeedService, userRepository, mock(CoachService.class));
    }

    private static CompletedSession ride(String userId) {
        CompletedSession s = new CompletedSession();
        s.setId("s1");
        s.setUserId(userId);
        s.setSportType("CYCLING");
        return s;
    }

    @Test
    void upload_computesMetricsFromTheUploadedBytesWithoutReadingThemBack() throws Exception {
        CompletedSession session = ride("u1");
        when(repository.findById("s1")).thenReturn(Optional.of(session));
        doAnswer(inv -> {
            inv.<CompletedSession>getArgument(0).setFitFileId("f1");
            return null;
        }).when(fitFileStore).store(session, FIT);
        when(normalizedSpeedService.computeNormalizedPowerFromFit(FIT, SportType.CYCLING))
                .thenReturn(OptionalDouble.of(250));

        CompletedSession saved = service.uploadFitFile("s1", "u1", new ByteArrayInputStream(FIT));

        assertThat(saved.getNormalizedPower()).isEqualTo(250);
        verify(fitFileStore, never()).read(any());
        verify(normalizedSpeedService, never()).computeNormalizedPowerFromFit(any(CompletedSession.class), any());
    }

    @Test
    void recompute_withBytesTheStoreDidNotKeep_computesNothingFromThem() {
        CompletedSession session = ride("u1"); // no storage pointer: nothing was stored
        when(normalizedSpeedService.computeNormalizedPowerFromFit((byte[]) isNull(), any()))
                .thenReturn(OptionalDouble.empty());

        service.recomputeMetricsAfterFitChange(session, FIT);

        verify(normalizedSpeedService).computeNormalizedPowerFromFit((byte[]) isNull(), any());
        assertThat(session.getNormalizedPower()).isNull();
    }
}
