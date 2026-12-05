package com.koval.trainingplannerbackend.race;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import com.koval.trainingplannerbackend.config.exceptions.ExternalServiceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Fills in a race's details (sport, date, place, distances, description) from its title.
 * <p>
 * The web search lookup runs first: it finds races the model has never heard of (small local
 * events) and the date of the next edition, which the model's own knowledge cannot know. The
 * model alone is the fallback when the search finds nothing. When neither yields anything,
 * the call fails instead of answering 200 with an untouched race, so the client can ask the
 * user to fill the details in.
 */
@Service
public class RaceCompletionService {

    private static final Logger log = LoggerFactory.getLogger(RaceCompletionService.class);
    private static final Pattern CODE_BLOCK = Pattern.compile("```(?:json)?\\s*\\n?(.*?)\\n?```", Pattern.DOTALL);

    private final ChatClient raceCompletionClient;
    private final WebSearchRaceService webSearchService;
    private final RaceService raceService;
    private final ObjectMapper objectMapper;
    private final ObjectReader leniencyReader;

    public RaceCompletionService(@Qualifier("raceCompletionClient") ChatClient raceCompletionClient,
                                  WebSearchRaceService webSearchService,
                                  RaceService raceService,
                                  ObjectMapper objectMapper) {
        this.raceCompletionClient = raceCompletionClient;
        this.webSearchService = webSearchService;
        this.raceService = raceService;
        this.objectMapper = objectMapper;
        // The AI sometimes invents enum values (e.g. for new race formats it doesn't know).
        // Treat unknown DistanceCategory values as null so the merge still applies the
        // valid fields; RaceService.backfillDistanceCategory will retry from the display string.
        this.leniencyReader = objectMapper
                .reader()
                .with(DeserializationFeature.READ_UNKNOWN_ENUM_VALUES_AS_NULL)
                .without(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                .forType(Race.class);
    }

    public Race completeRaceDetails(String raceId) {
        Race race = raceService.getRaceById(raceId);

        Race updates = fromWebSearch(race.getTitle());
        if (!hasDetails(updates)) {
            updates = fromModelKnowledge(race);
        }
        if (!hasDetails(updates)) {
            throw new ExternalServiceException("Race completion",
                    "no details found for race " + raceId);
        }
        // The user named the race: never let the lookup rename it.
        updates.setTitle(null);
        return raceService.updateRace(raceId, updates);
    }

    private Race fromWebSearch(String title) {
        Race found = webSearchService.searchRaceDetails(title);
        // searchRaceDetails is cached: work on a copy so the cached instance is never mutated.
        return found == null ? null : objectMapper.convertValue(found, Race.class);
    }

    private Race fromModelKnowledge(Race race) {
        try {
            String response = raceCompletionClient.prompt()
                    .user("Race title: \"" + race.getTitle() + "\". Complete the details.")
                    .call()
                    .content();
            return leniencyReader.readValue(extractJson(response));
        } catch (Exception e) {
            log.warn("AI completion failed for race {}: {}", race.getId(), e.getMessage());
            return null;
        }
    }

    /** True when the lookup produced at least one of the fields that make a race usable. */
    private static boolean hasDetails(Race r) {
        return r != null && (r.getSport() != null || r.getScheduledDate() != null
                || r.getLocation() != null || r.getDistance() != null);
    }

    static String extractJson(String response) {
        if (response == null) return "{}";
        String text = response.trim();
        Matcher m = CODE_BLOCK.matcher(text);
        if (m.find()) return m.group(1).trim();
        // The model sometimes wraps the object in a sentence: keep only the object.
        int start = text.indexOf('{');
        int end = text.lastIndexOf('}');
        return start >= 0 && end > start ? text.substring(start, end + 1) : text;
    }
}
