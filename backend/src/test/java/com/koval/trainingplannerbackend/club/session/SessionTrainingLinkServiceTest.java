package com.koval.trainingplannerbackend.club.session;

import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.recurring.RecurringSessionMaterializer;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.TrainingService;
import com.koval.trainingplannerbackend.training.model.CyclingTraining;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SessionTrainingLinkServiceTest {

    private ClubTrainingSessionRepository sessionRepository;
    private TrainingService trainingService;
    private TrainingAccessService trainingAccessService;
    private RecurringSessionMaterializer materializer;
    private SessionTrainingLinkService service;
    private CyclingTraining training;

    @BeforeEach
    void setUp() {
        sessionRepository = mock(ClubTrainingSessionRepository.class);
        trainingService = mock(TrainingService.class);
        trainingAccessService = mock(TrainingAccessService.class);
        materializer = mock(RecurringSessionMaterializer.class);
        service = new SessionTrainingLinkService(sessionRepository, mock(ClubGroupRepository.class),
                mock(ClubAuthorizationService.class), trainingService, trainingAccessService,
                materializer, mock(ApplicationEventPublisher.class));

        ClubTrainingSession session = new ClubTrainingSession();
        session.setId("s1");
        session.setClubId("club");
        session.setParticipantIds(new ArrayList<>());
        when(materializer.resolveOrMaterializeInClub("s1", "club")).thenReturn(session);
        when(sessionRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        training = new CyclingTraining();
        training.setId("t1");
        training.setCreatedBy("someone-else");
        training.setClubIds(new ArrayList<>());
        when(trainingService.getTrainingById("t1")).thenReturn(training);
    }

    @Test
    void sessionOfAnotherClub_isRejected() {
        when(materializer.resolveOrMaterializeInClub("foreign", "club"))
                .thenThrow(new ResourceNotFoundException("Session", "foreign"));

        assertThrows(ResourceNotFoundException.class,
                () -> service.linkTrainingToSession("coach", "club", "foreign", "t1", null));
        verify(trainingService, never()).addClubIdToTraining(anyString(), anyString());
    }

    @Test
    void unreadableTraining_isRejected() {
        doThrow(new AccessDeniedException("no")).when(trainingAccessService).verifyAccess("coach", training);

        assertThrows(AccessDeniedException.class,
                () -> service.linkTrainingToSession("coach", "club", "s1", "t1", null));
        verify(sessionRepository, never()).save(any());
    }

    @Test
    void readableButNotWritableTraining_isNotSharedWithClub() {
        doThrow(new AccessDeniedException("no")).when(trainingAccessService).verifyWriteAccess("coach", training);

        assertThrows(AccessDeniedException.class,
                () -> service.linkTrainingToSession("coach", "club", "s1", "t1", null));
        verify(trainingService, never()).addClubIdToTraining(anyString(), anyString());
        verify(sessionRepository, never()).save(any());
    }

    @Test
    void trainingAlreadySharedWithClub_linksWithoutWriteAccess() {
        training.setClubIds(new ArrayList<>(List.of("club")));
        doThrow(new AccessDeniedException("no")).when(trainingAccessService).verifyWriteAccess("coach", training);

        service.linkTrainingToSession("coach", "club", "s1", "t1", null);

        verify(trainingAccessService, never()).verifyWriteAccess("coach", training);
        verify(trainingService, never()).addClubIdToTraining(anyString(), anyString());
        verify(sessionRepository).save(any());
    }

    @Test
    void writableTraining_isSharedWithClub() {
        service.linkTrainingToSession("coach", "club", "s1", "t1", null);

        verify(trainingService).addClubIdToTraining("t1", "club");
    }
}
