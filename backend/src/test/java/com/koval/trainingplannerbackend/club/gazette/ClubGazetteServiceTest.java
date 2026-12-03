package com.koval.trainingplannerbackend.club.gazette;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.ClubProperties;
import com.koval.trainingplannerbackend.club.ClubRepository;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.media.MediaService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ClubGazetteServiceTest {

    private ClubGazetteEditionRepository editionRepository;
    private ClubAuthorizationService auth;
    private ClubGazetteService service;

    @BeforeEach
    void setUp() {
        editionRepository = mock(ClubGazetteEditionRepository.class);
        auth = mock(ClubAuthorizationService.class);
        service = new ClubGazetteService(editionRepository, mock(ClubGazettePostRepository.class), auth,
                mock(UserService.class), mock(MediaService.class), mock(ClubGazetteSnapshotService.class),
                mock(ClubRepository.class), mock(ClubProperties.class), mock(PostLinkResolver.class));
    }

    @Test
    void pastDraft_isHiddenFromPlainMembers() {
        stubEdition(LocalDateTime.now().minusDays(20), LocalDateTime.now().minusDays(13));
        when(auth.isAdminOrCoach("member", "club")).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () -> service.getEdition("member", "club", "e"));
    }

    @Test
    void pastDraft_isVisibleToCoaches() {
        stubEdition(LocalDateTime.now().minusDays(20), LocalDateTime.now().minusDays(13));
        when(auth.isAdminOrCoach("coach", "club")).thenReturn(true);

        assertEquals("e", service.getEdition("coach", "club", "e").id());
    }

    @Test
    void currentDraft_isPreviewableByMembers() {
        stubEdition(LocalDateTime.now().minusDays(2), LocalDateTime.now().plusDays(5));
        when(auth.isAdminOrCoach("member", "club")).thenReturn(false);

        assertEquals("e", service.getEdition("member", "club", "e").id());
    }

    @Test
    void listEditions_clampsPaging() {
        when(editionRepository.findByClubIdOrderByPeriodStartDesc("club", PageRequest.of(0, 100)))
                .thenReturn(List.of());

        service.listEditions("member", "club", -3, 1_000_000);

        verify(editionRepository).findByClubIdOrderByPeriodStartDesc("club", PageRequest.of(0, 100));
    }

    private void stubEdition(LocalDateTime start, LocalDateTime end) {
        ClubGazetteEdition e = new ClubGazetteEdition();
        e.setId("e");
        e.setClubId("club");
        e.setStatus(GazetteStatus.DRAFT);
        e.setPeriodStart(start);
        e.setPeriodEnd(end);
        when(editionRepository.findById("e")).thenReturn(Optional.of(e));
    }
}
