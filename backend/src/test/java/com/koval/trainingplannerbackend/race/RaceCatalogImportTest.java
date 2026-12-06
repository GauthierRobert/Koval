package com.koval.trainingplannerbackend.race;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import java.io.InputStream;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** The bundled catalog must stay importable: valid JSON, valid entries, one key per race. */
class RaceCatalogImportTest {

    @Test
    void bundledCatalog_everyEntryIsValidAndUnique() throws Exception {
        List<RaceCatalogEntry> entries;
        try (InputStream in = new ClassPathResource(RaceCatalogImport.RESOURCE).getInputStream()) {
            entries = new ObjectMapper().readValue(in, new TypeReference<>() {});
        }
        assertThat(entries).isNotEmpty();
        Set<String> keys = new HashSet<>();
        for (RaceCatalogEntry e : entries) {
            assertThat(RaceCatalogImport.isValid(e)).as(e.title()).isTrue();
            assertThat(e.latitude()).as(e.title()).isNotNull();
            assertThat(e.longitude()).as(e.title()).isNotNull();
            assertThat(keys.add(RaceCatalogImport.catalogKey(e))).as("duplicate " + e.title()).isTrue();
            if (e.distanceCategory() != null) {
                assertThat(DistanceCategory.allowedFor(e.sport()))
                        .as(e.title())
                        .contains(DistanceCategory.valueOf(e.distanceCategory()));
            }
        }
    }

    @Test
    void catalogKey_isStableAcrossAccentsCaseAndPunctuation() {
        assertThat(RaceCatalogImport.catalogKey(entry("Liège–Bastogne–Liège Challenge", "cycling")))
                .isEqualTo("CYCLING:liege-bastogne-liege-challenge");
        assertThat(RaceCatalogImport.catalogKey(entry("  IRONMAN 70.3 Nice ", "TRIATHLON")))
                .isEqualTo("TRIATHLON:ironman-70-3-nice");
    }

    @Test
    void isValid_rejectsUnknownSportBadDateAndOutOfRangeCoordinates() {
        assertThat(RaceCatalogImport.isValid(entry("Race", "CURLING"))).isFalse();
        assertThat(RaceCatalogImport.isValid(new RaceCatalogEntry("Race", "RUNNING", null, null, null,
                null, null, null, null, null, null, null, null, "next spring", false, null, null))).isFalse();
        assertThat(RaceCatalogImport.isValid(new RaceCatalogEntry("Race", "RUNNING", null, null, null,
                null, null, null, null, null, null, null, null, "2027-04-04", false, 95.0, 4.0))).isFalse();
        assertThat(RaceCatalogImport.isValid(entry("Race", "RUNNING"))).isTrue();
    }

    private static RaceCatalogEntry entry(String title, String sport) {
        return new RaceCatalogEntry(title, sport, "Namur", "Belgium", null, null, null,
                null, null, null, null, null, null, "2027-04-04", true, 50.4674, 4.872);
    }
}
