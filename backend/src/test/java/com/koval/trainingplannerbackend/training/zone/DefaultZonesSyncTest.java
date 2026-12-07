package com.koval.trainingplannerbackend.training.zone;

import com.koval.trainingplannerbackend.training.model.SportType;
import org.junit.jupiter.api.Test;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * {@link ZoneUtils} is the single source of truth for Koval's built-in zones. The frontend reads
 * them from {@code default-zones.json} and the end-user skills document them in
 * {@code default-zones.md}: this test fails as soon as a copy drifts.
 */
class DefaultZonesSyncTest {

    private static final Path REPO = Path.of("..");
    private static final Path FRONTEND_JSON = REPO.resolve("frontend/src/app/services/default-zones.json");
    private static final List<Path> SKILL_TABLES = List.of(
            REPO.resolve("skills/koval-athlete/resources/default-zones.md"),
            REPO.resolve("skills/koval-coach/resources/default-zones.md"));
    private static final List<SportType> SPORTS = List.of(SportType.CYCLING, SportType.RUNNING, SportType.SWIMMING);

    /** "| Z2   | 56-75   | 65     | Endurance | ..." or, in the heart-rate tables, without a target. */
    private static final Pattern ROW = Pattern.compile(
            "^\\|\\s*(Z\\w+)\\s*\\|\\s*(\\d+)(?:-(\\d+)|\\+)\\s*\\|\\s*(?:(\\d+)\\s*\\|)?\\s*([^|]+?)\\s*\\|", Pattern.MULTILINE);

    @Test
    void frontendJsonMatchesZoneUtils() throws IOException {
        JsonNode root = new ObjectMapper().readTree(Files.readString(FRONTEND_JSON));
        for (SportType sport : SPORTS) {
            assertSameSystem(root.get("power").get(sport.name()), ZoneUtils.getDefaultZoneSystem(sport), sport + " power");
            assertSameSystem(root.get("heartRate").get(sport.name()), ZoneUtils.getDefaultHeartRateZoneSystem(sport),
                    sport + " heart rate");
            assertThat(root.get("warmupPercent").get(sport.name()).asInt()).isEqualTo(ZoneUtils.warmupPercent(sport));
            assertThat(root.get("cooldownPercent").get(sport.name()).asInt()).isEqualTo(ZoneUtils.cooldownPercent(sport));
        }
    }

    @Test
    void skillTablesMatchZoneUtils() throws IOException {
        List<List<Zone>> expected = new ArrayList<>();
        for (SportType sport : SPORTS) expected.add(ZoneUtils.getDefaultZoneSystem(sport).getZones());
        for (SportType sport : SPORTS) expected.add(ZoneUtils.getDefaultHeartRateZoneSystem(sport).getZones());

        for (Path doc : SKILL_TABLES) {
            List<List<Zone>> tables = tables(Files.readString(doc));
            assertThat(tables).as("zone tables in %s (bike, run, swim, then their heart-rate tables)", doc)
                    .hasSize(expected.size());
            for (int t = 0; t < expected.size(); t++) {
                List<Zone> want = expected.get(t);
                List<Zone> got = tables.get(t);
                assertThat(got).as("table %d of %s", t + 1, doc).hasSize(want.size());
                for (int i = 0; i < want.size(); i++) {
                    Zone w = want.get(i);
                    Zone g = got.get(i);
                    String where = doc.getFileName() + " table " + (t + 1) + " " + w.label();
                    assertThat(g.label()).as(where).isEqualTo(w.label());
                    assertThat(g.low()).as(where + " low").isEqualTo(w.low());
                    if (w.high() >= ZoneUtils.OPEN_TOP) {
                        assertThat(g.high()).as(where + " open-ended (write 'N+')").isGreaterThanOrEqualTo(ZoneUtils.OPEN_TOP);
                    } else {
                        assertThat(g.high()).as(where + " high").isEqualTo(w.high());
                    }
                    assertThat(g.target()).as(where + " target").isEqualTo(w.target());
                    assertThat(g.description()).as(where + " name").isEqualTo(w.description());
                }
            }
        }
    }

    /** Every zone table of a skill document, in order (rows grouped until a non-row line). */
    private static List<List<Zone>> tables(String markdown) {
        List<List<Zone>> tables = new ArrayList<>();
        List<Zone> current = null;
        for (String line : markdown.split("\\R")) {
            Matcher m = ROW.matcher(line);
            if (m.find()) {
                if (current == null) {
                    current = new ArrayList<>();
                    tables.add(current);
                }
                int high = m.group(3) != null ? Integer.parseInt(m.group(3)) : ZoneUtils.OPEN_TOP + 100;
                Integer target = m.group(4) != null ? Integer.valueOf(m.group(4)) : null;
                current.add(new Zone(m.group(1), Integer.parseInt(m.group(2)), high, m.group(5), target));
            } else if (!line.startsWith("|")) {
                current = null;
            }
        }
        return tables;
    }

    private static void assertSameSystem(JsonNode json, ZoneSystem expected, String what) {
        assertThat(json.get("referenceType").asText()).as(what).isEqualTo(expected.getReferenceType().name());
        JsonNode zones = json.get("zones");
        assertThat(zones.size()).as(what + " zone count").isEqualTo(expected.getZones().size());
        for (int i = 0; i < zones.size(); i++) {
            JsonNode z = zones.get(i);
            Zone e = expected.getZones().get(i);
            assertThat(z.get("label").asText()).as(what).isEqualTo(e.label());
            assertThat(z.get("low").asInt()).as(what + " " + e.label()).isEqualTo(e.low());
            assertThat(z.get("high").asInt()).as(what + " " + e.label()).isEqualTo(e.high());
            assertThat(z.get("description").asText()).as(what + " " + e.label()).isEqualTo(e.description());
            Integer target = z.has("target") ? z.get("target").asInt() : null;
            assertThat(target).as(what + " " + e.label() + " target").isEqualTo(e.target());
        }
    }
}
