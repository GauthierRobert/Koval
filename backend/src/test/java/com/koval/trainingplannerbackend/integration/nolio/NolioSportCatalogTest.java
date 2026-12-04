package com.koval.trainingplannerbackend.integration.nolio;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioApiClient;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class NolioSportCatalogTest {

    @Test
    void classify_matchesEnglishAndFrenchNames() {
        assertEquals(SportType.CYCLING, NolioSportCatalog.classify("Road cycling"));
        assertEquals(SportType.CYCLING, NolioSportCatalog.classify("Vélo de route"));
        assertEquals(SportType.CYCLING, NolioSportCatalog.classify("VTT"));
        assertEquals(SportType.CYCLING, NolioSportCatalog.classify("Virtual ride"));
        assertEquals(SportType.RUNNING, NolioSportCatalog.classify("Trail"));
        assertEquals(SportType.RUNNING, NolioSportCatalog.classify("Course à pied"));
        assertEquals(SportType.SWIMMING, NolioSportCatalog.classify("Natation"));
        assertNull(NolioSportCatalog.classify("Triathlon"));
        assertNull(NolioSportCatalog.classify("Musculation"));
    }

    @Test
    void ids_resolveBothWays_andListIsCached() throws Exception {
        ObjectMapper json = new ObjectMapper();
        List<JsonNode> rows = new ArrayList<>();
        for (String[] s : new String[][]{{"spt_mtb", "VTT"}, {"spt_road", "Road cycling"}, {"spt_run", "Running"}}) {
            rows.add(json.readTree("{\"id\":\"" + s[0] + "\",\"name\":\"" + s[1] + "\"}"));
        }
        NolioApiClient api = mock(NolioApiClient.class);
        User user = new User();
        user.setId("u1");
        when(api.listSports(user)).thenReturn(rows);
        NolioSportCatalog catalog = new NolioSportCatalog(api);

        assertEquals("spt_road", catalog.toNolioSportId(user, SportType.CYCLING), "preferred name wins over first match");
        assertEquals("spt_run", catalog.toNolioSportId(user, SportType.RUNNING));
        assertNull(catalog.toNolioSportId(user, SportType.SWIMMING));
        assertEquals(SportType.CYCLING, catalog.toSportType(user, "spt_mtb"));
        assertNull(catalog.toSportType(user, "spt_missing"));
        verify(api, times(1)).listSports(user);
    }
}
