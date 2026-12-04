package com.koval.trainingplannerbackend.integration.nolio;

import com.fasterxml.jackson.databind.JsonNode;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioApiClient;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Maps Nolio API v2 sports ({@code spt_...} opaque ids, listed by {@code GET sports/}) to our
 * {@link SportType} and back. v2 ids cannot be hardcoded or parsed, so sports are matched on
 * their name, in English or French. The list is cached per user for a few hours.
 */
@Component
public class NolioSportCatalog {

    private static final Duration TTL = Duration.ofHours(6);

    /** Names tried first when choosing the sport of an outgoing workout. */
    private static final Map<SportType, List<String>> PREFERRED = Map.of(
            SportType.CYCLING, List.of("road cycling", "cyclisme sur route", "velo de route", "cycling", "cyclisme", "velo"),
            SportType.RUNNING, List.of("running", "course a pied", "run"),
            SportType.SWIMMING, List.of("swimming", "natation", "pool swimming", "natation en piscine"),
            SportType.BRICK, List.of("triathlon", "multisport", "other", "autre"));

    private final NolioApiClient apiClient;
    private final Cache<String, Map<String, String>> sportsByUser = Caffeine.newBuilder()
            .maximumSize(5_000).expireAfterWrite(TTL).build();

    public NolioSportCatalog(NolioApiClient apiClient) {
        this.apiClient = apiClient;
    }

    /** Our sport for a Nolio sport id, or null when it is none we support (or unknown). */
    public SportType toSportType(User user, String nolioSportId) {
        if (nolioSportId == null) return null;
        return classify(sports(user).get(nolioSportId));
    }

    /** The Nolio sport id to use for a workout of {@code sport}, or null when the account has none that fits. */
    public String toNolioSportId(User user, SportType sport) {
        Map<String, String> sports = sports(user);
        SportType wanted = sport != null ? sport : SportType.CYCLING;
        for (String preferred : PREFERRED.get(wanted)) {
            for (Map.Entry<String, String> entry : sports.entrySet()) {
                if (preferred.equals(normalize(entry.getValue()))) return entry.getKey();
            }
        }
        for (Map.Entry<String, String> entry : sports.entrySet()) {
            if (classify(entry.getValue()) == wanted) return entry.getKey();
        }
        return null;
    }

    /** Sport id → display name, as listed for this user. */
    private Map<String, String> sports(User user) {
        return sportsByUser.get(user.getId(), id -> {
            Map<String, String> byId = new LinkedHashMap<>();
            for (JsonNode row : apiClient.listSports(user)) {
                String sportId = row.path("id").asText(null);
                String name = firstText(row, "name", "label", "key", "slug");
                if (sportId != null && name != null) byId.put(sportId, name);
            }
            return byId;
        });
    }

    /** Classifies a Nolio sport name; package-visible for tests. */
    static SportType classify(String name) {
        if (name == null) return null;
        String n = normalize(name);
        if (n.contains("triathlon") || n.contains("duathlon") || n.contains("multisport")) return null;
        if (n.contains("swim") || n.contains("natation") || n.contains("nage")) return SportType.SWIMMING;
        if (n.contains("run") || n.contains("course a pied") || n.contains("trail")
                || n.contains("treadmill") || n.contains("tapis")) return SportType.RUNNING;
        if (n.contains("cycl") || n.contains("bike") || n.contains("velo") || n.contains("vtt")
                || n.contains("mtb") || n.contains("gravel") || n.contains("home trainer")
                || n.contains("ride")) return SportType.CYCLING;
        return null;
    }

    private static String normalize(String value) {
        String ascii = Normalizer.normalize(value, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return ascii.toLowerCase(Locale.ROOT).replace('_', ' ').replace('-', ' ').trim();
    }

    private static String firstText(JsonNode row, String... fields) {
        for (String field : fields) {
            String value = row.path(field).asText(null);
            if (value != null && !value.isBlank()) return value;
        }
        return null;
    }
}
