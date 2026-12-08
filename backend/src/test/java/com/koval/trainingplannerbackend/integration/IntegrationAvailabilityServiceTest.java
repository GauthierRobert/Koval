package com.koval.trainingplannerbackend.integration;

import com.koval.trainingplannerbackend.auth.GoogleOAuthService;
import com.koval.trainingplannerbackend.integration.coros.CorosOAuthService;
import com.koval.trainingplannerbackend.integration.garmin.GarminOAuthService;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import com.koval.trainingplannerbackend.integration.polar.PolarOAuthService;
import com.koval.trainingplannerbackend.integration.suunto.SuuntoOAuthService;
import com.koval.trainingplannerbackend.integration.wahoo.WahooOAuthService;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class IntegrationAvailabilityServiceTest {

    private final GoogleOAuthService google = mock(GoogleOAuthService.class);
    private final GarminOAuthService garmin = mock(GarminOAuthService.class);
    private final PolarOAuthService polar = mock(PolarOAuthService.class);
    private final CorosOAuthService coros = mock(CorosOAuthService.class);
    private final WahooOAuthService wahoo = mock(WahooOAuthService.class);
    private final SuuntoOAuthService suunto = mock(SuuntoOAuthService.class);
    private final NolioOAuthService nolio = mock(NolioOAuthService.class);

    private final IntegrationAvailabilityService service =
            new IntegrationAvailabilityService(google, garmin, polar, coros, wahoo, suunto, nolio);

    @Test
    void current_reportsEachProviderConfiguration() {
        when(google.isConfigured()).thenReturn(true);
        when(polar.isConfigured()).thenReturn(true);
        when(suunto.isConfigured()).thenReturn(true);
        when(wahoo.isConfigured()).thenReturn(true);

        IntegrationAvailability availability = service.current();

        assertThat(availability.strava()).isTrue();
        assertThat(availability.google()).isTrue();
        assertThat(availability.polar()).isTrue();
        assertThat(availability.suunto()).isTrue();
        assertThat(availability.wahoo()).isTrue();
        assertThat(availability.garmin()).isFalse();
        assertThat(availability.coros()).isFalse();
        assertThat(availability.nolioSharedApp()).isFalse();
    }

    @Test
    void current_neverOffersAZwiftAccountLink() {
        assertThat(service.current().zwiftAccount()).isFalse();
    }
}
