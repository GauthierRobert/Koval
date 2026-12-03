package com.koval.trainingplannerbackend.club.recurring;

import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSessionRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RecurringSessionMaterializerTest {

    private final ClubTrainingSessionRepository sessionRepo = mock(ClubTrainingSessionRepository.class);
    private final RecurringSessionTemplateRepository templateRepo = mock(RecurringSessionTemplateRepository.class);
    private final RecurringSessionMaterializer materializer = new RecurringSessionMaterializer(sessionRepo, templateRepo);

    @Test
    void materializedSessionOfAnotherClub_isNotFound() {
        ClubTrainingSession s = new ClubTrainingSession();
        s.setId("s1");
        s.setClubId("other");
        when(sessionRepo.findById("s1")).thenReturn(Optional.of(s));

        assertThrows(ResourceNotFoundException.class, () -> materializer.resolveOrMaterializeInClub("s1", "club"));
    }

    @Test
    void materializedSessionOfSameClub_isReturned() {
        ClubTrainingSession s = new ClubTrainingSession();
        s.setId("s1");
        s.setClubId("club");
        when(sessionRepo.findById("s1")).thenReturn(Optional.of(s));

        assertSame(s, materializer.resolveOrMaterializeInClub("s1", "club"));
    }

    @Test
    void virtualOccurrenceOfAnotherClubsTemplate_isNeverMaterialized() {
        RecurringSessionTemplate template = new RecurringSessionTemplate();
        template.setId("tpl");
        template.setClubId("other");
        when(templateRepo.findById("tpl")).thenReturn(Optional.of(template));
        when(sessionRepo.findByRecurringTemplateIdAndScheduledAtBetween(any(), any(), any())).thenReturn(List.of());

        assertThrows(ResourceNotFoundException.class,
                () -> materializer.resolveOrMaterializeInClub("virtual:tpl:2026-12-07", "club"));
        verify(sessionRepo, never()).save(any());
    }
}
