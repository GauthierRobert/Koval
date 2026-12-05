package com.koval.trainingplannerbackend.race;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.chat.client.ChatClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.RETURNS_DEEP_STUBS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Unit tests for RaceCompletionService:
 * - web search first, model knowledge only when the search finds nothing
 * - JSON extraction from markdown code fences or surrounding prose
 * - Unknown enum values tolerated (READ_UNKNOWN_ENUM_VALUES_AS_NULL)
 * - Nothing found anywhere fails (502) instead of answering with an untouched race
 */
class RaceCompletionServiceTest {

    private ChatClient chatClient;
    private RaceService raceService;
    private WebSearchRaceService webSearch;
    private RaceCompletionService service;
    private Race existing;

    @BeforeEach
    void setup() {
        chatClient = mock(ChatClient.class, RETURNS_DEEP_STUBS);
        raceService = mock(RaceService.class);
        webSearch = mock(WebSearchRaceService.class);
        service = new RaceCompletionService(chatClient, webSearch, raceService, new ObjectMapper());

        existing = new Race();
        existing.setId("race-1");
        existing.setTitle("Ironman Nice");
        when(raceService.getRaceById("race-1")).thenReturn(existing);
        when(raceService.updateRace(eq("race-1"), any(Race.class))).thenAnswer(inv -> inv.getArgument(1));
        // Default: the web search finds nothing (its error fallback is a title-only race).
        Race titleOnly = new Race();
        titleOnly.setTitle("Ironman Nice");
        when(webSearch.searchRaceDetails("Ironman Nice")).thenReturn(titleOnly);
    }

    @Test
    @DisplayName("Web search result is applied without renaming the race or asking the model")
    void completeRaceDetails_givenWebSearchHit_appliesItAndKeepsTitle() {
        Race found = new Race();
        found.setTitle("IRONMAN France Nice");
        found.setSport("TRIATHLON");
        found.setScheduledDate("2027-06-27");
        when(webSearch.searchRaceDetails("Ironman Nice")).thenReturn(found);

        service.completeRaceDetails("race-1");

        ArgumentCaptor<Race> captor = ArgumentCaptor.forClass(Race.class);
        verify(raceService).updateRace(eq("race-1"), captor.capture());
        assertThat(captor.getValue().getScheduledDate()).isEqualTo("2027-06-27");
        assertThat(captor.getValue().getSport()).isEqualTo("TRIATHLON");
        assertThat(captor.getValue().getTitle()).isNull();
        // The cached search result must not be mutated.
        assertThat(found.getTitle()).isEqualTo("IRONMAN France Nice");
        verify(chatClient, never()).prompt();
    }

    private void aiResponds(String content) {
        when(chatClient.prompt().user(anyString()).call().content()).thenReturn(content);
    }

    @Test
    @DisplayName("Parses JSON wrapped in a markdown code fence and applies the update")
    void completeRaceDetails_givenFencedJson_appliesUpdate() {
        aiResponds("""
                Here are the details:
                ```json
                {"sport": "TRIATHLON", "country": "France", "distanceCategory": "TRI_IRONMAN"}
                ```
                """);

        service.completeRaceDetails("race-1");

        ArgumentCaptor<Race> captor = ArgumentCaptor.forClass(Race.class);
        verify(raceService).updateRace(eq("race-1"), captor.capture());
        assertThat(captor.getValue().getSport()).isEqualTo("TRIATHLON");
        assertThat(captor.getValue().getCountry()).isEqualTo("France");
        assertThat(captor.getValue().getDistanceCategory()).isEqualTo(DistanceCategory.TRI_IRONMAN);
    }

    @Test
    @DisplayName("Parses JSON surrounded by prose, without a code fence")
    void completeRaceDetails_givenRawJson_appliesUpdate() {
        aiResponds("""
                Sure! {"sport": "CYCLING", "location": "Bedoin"} Hope this helps.
                """);

        service.completeRaceDetails("race-1");

        ArgumentCaptor<Race> captor = ArgumentCaptor.forClass(Race.class);
        verify(raceService).updateRace(eq("race-1"), captor.capture());
        assertThat(captor.getValue().getSport()).isEqualTo("CYCLING");
        assertThat(captor.getValue().getLocation()).isEqualTo("Bedoin");
    }

    @Test
    @DisplayName("Unknown DistanceCategory values are tolerated as null; valid fields still apply")
    void completeRaceDetails_givenUnknownEnumValue_appliesRemainingFields() {
        aiResponds("""
                ```json
                {"sport": "TRIATHLON", "distanceCategory": "MADE_UP_FORMAT", "country": "France"}
                ```
                """);

        service.completeRaceDetails("race-1");

        ArgumentCaptor<Race> captor = ArgumentCaptor.forClass(Race.class);
        verify(raceService).updateRace(eq("race-1"), captor.capture());
        assertThat(captor.getValue().getDistanceCategory()).isNull();
        assertThat(captor.getValue().getSport()).isEqualTo("TRIATHLON");
        assertThat(captor.getValue().getCountry()).isEqualTo("France");
    }

    @Test
    @DisplayName("Unknown JSON properties are ignored instead of failing")
    void completeRaceDetails_givenUnknownProperties_ignoresThem() {
        aiResponds("""
                ```json
                {"sport": "RUNNING", "inventedField": "whatever"}
                ```
                """);

        service.completeRaceDetails("race-1");

        ArgumentCaptor<Race> captor = ArgumentCaptor.forClass(Race.class);
        verify(raceService).updateRace(eq("race-1"), captor.capture());
        assertThat(captor.getValue().getSport()).isEqualTo("RUNNING");
    }

    @Test
    @DisplayName("Unparseable response fails instead of returning the untouched race")
    void completeRaceDetails_givenGarbageResponse_throws() {
        aiResponds("Sorry, I could not find any information about this race.");

        assertThatThrownBy(() -> service.completeRaceDetails("race-1"))
                .isInstanceOf(ExternalServiceException.class);
        verify(raceService, never()).updateRace(anyString(), any(Race.class));
    }

    @Test
    @DisplayName("Null AI response fails instead of a no-op merge")
    void completeRaceDetails_givenNullResponse_throws() {
        aiResponds(null);

        assertThatThrownBy(() -> service.completeRaceDetails("race-1"))
                .isInstanceOf(ExternalServiceException.class);
        verify(raceService, never()).updateRace(anyString(), any(Race.class));
    }
}
