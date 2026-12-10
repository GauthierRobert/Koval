package com.koval.trainingplannerbackend.club.feed;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.integration.strava.StravaApiClient;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StravaKudosServiceTest {

    private final ClubFeedEventRepository eventRepository = mock(ClubFeedEventRepository.class);
    private final UserService userService = mock(UserService.class);
    private final StravaApiClient strava = mock(StravaApiClient.class);
    private final ClubAuthorizationService auth = mock(ClubAuthorizationService.class);
    private final StravaKudosService service = new StravaKudosService(eventRepository, userService, strava,
            mock(ClubFeedSseBroadcaster.class), auth, mock(ClubFeedEventStore.class));

    @Test
    void nonMember_isForbidden() {
        doThrow(new ForbiddenOperationException("no")).when(auth).requireActiveMember("u", "club");

        assertThrows(ForbiddenOperationException.class, () -> service.giveKudosToAll("u", "club", "e1"));
        verify(eventRepository, never()).findById(anyString());
    }

    @Test
    void eventOfAnotherClub_isNotFound() {
        ClubFeedEvent event = new ClubFeedEvent();
        event.setId("e1");
        event.setClubId("other");
        when(eventRepository.findById("e1")).thenReturn(Optional.of(event));

        assertThrows(ResourceNotFoundException.class, () -> service.giveKudosToAll("u", "club", "e1"));
        verify(strava, never()).giveKudos(any(), any());
        verify(eventRepository, never()).save(any());
    }
}
