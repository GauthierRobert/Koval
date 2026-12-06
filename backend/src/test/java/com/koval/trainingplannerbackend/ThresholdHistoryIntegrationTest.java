package com.koval.trainingplannerbackend;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Heart-rate thresholds on the profile and the dated threshold history. */
class ThresholdHistoryIntegrationTest extends BaseIntegrationTest {

    @Test
    @DisplayName("PUT /api/auth/settings stores heart-rate thresholds and records the history")
    void updateSettings_heartRate_recordsHistory() throws Exception {
        String token = loginAthlete("hr-athlete");

        mockMvc.perform(put("/api/auth/settings")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"ftp": 250, "maxHr": 190, "lthr": 170, "restingHr": 48}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.maxHr").value(190))
                .andExpect(jsonPath("$.lthr").value(170))
                .andExpect(jsonPath("$.restingHr").value(48));

        mockMvc.perform(get("/api/thresholds/history").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.type == 'LTHR')].value").value(170))
                .andExpect(jsonPath("$[?(@.type == 'MAX_HR')].value").value(190));
    }

    @Test
    @DisplayName("PUT /api/auth/settings rejects a threshold heart rate above max heart rate")
    void updateSettings_lthrAboveMax_returns400() throws Exception {
        String token = loginAthlete("hr-athlete-2");

        mockMvc.perform(put("/api/auth/settings")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"maxHr": 170, "lthr": 180}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("GET /api/thresholds/history for another athlete without coaching them is forbidden")
    void history_otherAthlete_forbidden() throws Exception {
        String token = loginAthlete("hr-athlete-3");
        loginAthlete("someone-else");

        mockMvc.perform(get("/api/thresholds/history").param("athleteId", "someone-else")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isForbidden());
    }
}
