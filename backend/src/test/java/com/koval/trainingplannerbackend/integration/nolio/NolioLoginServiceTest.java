package com.koval.trainingplannerbackend.integration.nolio;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class NolioLoginServiceTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void displayName_joinsFirstAndLastName() throws Exception {
        assertEquals("Jane Doe", NolioLoginService.displayName(
                mapper.readTree("{\"id\":\"usr_1\",\"first_name\":\"Jane\",\"last_name\":\"Doe\"}")));
    }

    @Test
    void displayName_fallsBackToUsername() throws Exception {
        assertEquals("jdoe", NolioLoginService.displayName(
                mapper.readTree("{\"id\":\"usr_1\",\"username\":\"jdoe\"}")));
    }

    @Test
    void displayName_nullWhenNoNameField() throws Exception {
        assertNull(NolioLoginService.displayName(mapper.readTree("{\"id\":\"usr_1\"}")));
    }
}
