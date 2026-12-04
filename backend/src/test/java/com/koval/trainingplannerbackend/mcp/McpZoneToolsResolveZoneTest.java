package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.training.zone.ZoneReferenceType;
import com.koval.trainingplannerbackend.training.zone.ZoneSystem;
import com.koval.trainingplannerbackend.training.zone.ZoneSystemService;
import com.koval.trainingplannerbackend.training.zone.ZoneUtils;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * {@code resolveZone} must read pace references (sec/km, sec/100m) as % of reference speed, the
 * convention every pace zone system uses (higher % = faster).
 */
class McpZoneToolsResolveZoneTest {

    private final ZoneSystemService service = mock(ZoneSystemService.class);
    private final McpZoneTools tools = new McpZoneTools(service);

    @BeforeEach
    void authenticate() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("athlete-1", null, List.of()));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void slowerThanThresholdPace_isAnEasierZone() {
        when(service.getZoneSystemWithAccess(any(), any())).thenReturn(ZoneUtils.getDefaultZoneSystem(SportType.RUNNING));

        // 4:50/km against a 4:30/km threshold = 93% of threshold speed -> Z3 Tempo (86-95)
        assertThat(tools.resolveZone("run", 290, 270)).startsWith("Zone 3 (Z3)").contains("93.1%");
        // 4:10/km is faster than threshold -> 108% -> Z5
        assertThat(tools.resolveZone("run", 250, 270)).startsWith("Zone 5 (Z5)");
    }

    @Test
    void powerIsStillValueOverReference() {
        when(service.getZoneSystemWithAccess(any(), any())).thenReturn(ZoneUtils.getDefaultZoneSystem(SportType.CYCLING));

        assertThat(tools.resolveZone("bike", 225, 250)).contains("90.0%").doesNotStartWith("Error");
    }

    @Test
    void valueBetweenIntegerBounds_fallsInLowerZone() {
        ZoneSystem run = ZoneUtils.getDefaultZoneSystem(SportType.RUNNING);
        when(service.getZoneSystemWithAccess(any(), any())).thenReturn(run);

        // 270/283 = 95.4%: between Z3 (86-95) and Z4 (96-105); must not be "no zone"
        assertThat(tools.resolveZone("run", 283, 270)).startsWith("Zone 3 (Z3)");
        assertThat(run.getReferenceType()).isEqualTo(ZoneReferenceType.THRESHOLD_PACE);
    }
}
