package com.koval.trainingplannerbackend.integration;

import com.koval.trainingplannerbackend.auth.GoogleOAuthService;
import com.koval.trainingplannerbackend.integration.coros.CorosOAuthService;
import com.koval.trainingplannerbackend.integration.garmin.GarminOAuthService;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import com.koval.trainingplannerbackend.integration.polar.PolarOAuthService;
import com.koval.trainingplannerbackend.integration.suunto.SuuntoOAuthService;
import com.koval.trainingplannerbackend.integration.wahoo.WahooOAuthService;
import org.springframework.stereotype.Service;

/** Reports which provider connections are configured on this server (see {@link IntegrationAvailability}). */
@Service
public class IntegrationAvailabilityService {

    private final GoogleOAuthService googleOAuthService;
    private final GarminOAuthService garminOAuthService;
    private final PolarOAuthService polarOAuthService;
    private final CorosOAuthService corosOAuthService;
    private final WahooOAuthService wahooOAuthService;
    private final SuuntoOAuthService suuntoOAuthService;
    private final NolioOAuthService nolioOAuthService;

    public IntegrationAvailabilityService(GoogleOAuthService googleOAuthService,
                                          GarminOAuthService garminOAuthService,
                                          PolarOAuthService polarOAuthService,
                                          CorosOAuthService corosOAuthService,
                                          WahooOAuthService wahooOAuthService,
                                          SuuntoOAuthService suuntoOAuthService,
                                          NolioOAuthService nolioOAuthService) {
        this.googleOAuthService = googleOAuthService;
        this.garminOAuthService = garminOAuthService;
        this.polarOAuthService = polarOAuthService;
        this.corosOAuthService = corosOAuthService;
        this.wahooOAuthService = wahooOAuthService;
        this.suuntoOAuthService = suuntoOAuthService;
        this.nolioOAuthService = nolioOAuthService;
    }

    public IntegrationAvailability current() {
        return new IntegrationAvailability(
                true, // Strava credentials are mandatory: the server does not start without them.
                googleOAuthService.isConfigured(),
                garminOAuthService.isConfigured(),
                polarOAuthService.isConfigured(),
                corosOAuthService.isConfigured(),
                wahooOAuthService.isConfigured(),
                suuntoOAuthService.isConfigured(),
                nolioOAuthService.isConfigured(),
                false);
    }
}
