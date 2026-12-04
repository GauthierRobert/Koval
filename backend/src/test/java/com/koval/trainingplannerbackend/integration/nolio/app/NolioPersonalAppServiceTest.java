package com.koval.trainingplannerbackend.integration.nolio.app;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.integration.nolio.NolioConnectionService;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class NolioPersonalAppServiceTest {

    private static final String USER_ID = "u1";

    private final NolioPersonalAppRepository repository = mock(NolioPersonalAppRepository.class);
    private final NolioCredentialsResolver resolver = mock(NolioCredentialsResolver.class);
    private final NolioConnectionService connectionService = mock(NolioConnectionService.class);
    private final NolioOAuthService oauthService = mock(NolioOAuthService.class);
    private final UserService userService = mock(UserService.class);
    private final NolioPersonalAppService service =
            new NolioPersonalAppService(repository, resolver, connectionService, oauthService, userService);

    private final User user = new User();

    @BeforeEach
    void setUp() {
        user.setId(USER_ID);
        when(userService.getUserById(USER_ID)).thenReturn(user);
        when(repository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(resolver.shared()).thenReturn(Optional.empty());
        when(oauthService.redirectUri()).thenReturn("https://app/auth/nolio/callback");
    }

    @Test
    void save_firstTimeWithoutClientSecret_isRejected() {
        when(repository.findByUserId(USER_ID)).thenReturn(Optional.empty());

        assertThrows(ValidationException.class,
                () -> service.save(USER_ID, new SaveNolioPersonalAppRequest("cid", " ", null)));
    }

    @Test
    void save_firstTime_returnsWebhookPathButNeverSecrets() {
        when(repository.findByUserId(USER_ID)).thenReturn(Optional.empty());

        NolioPersonalAppResponse response =
                service.save(USER_ID, new SaveNolioPersonalAppRequest(" cid ", "secret", "whsec_1"));

        assertTrue(response.configured());
        assertEquals("cid", response.clientId());
        assertTrue(response.hasWebhookSecret());
        assertTrue(response.webhookPath().startsWith("/api/integration/nolio/webhook/napp_"));
        assertFalse(response.toString().contains("whsec_1"));
    }

    @Test
    void save_whileConnectedThroughSharedApp_disconnectsFirst() {
        user.setNolioAccessToken("shared-token");
        when(repository.findByUserId(USER_ID)).thenReturn(Optional.empty());

        service.save(USER_ID, new SaveNolioPersonalAppRequest("cid", "secret", null));

        verify(connectionService).disconnect(USER_ID);
    }

    @Test
    void save_newClientId_disconnects_butSecretRotationKeepsConnection() {
        user.setNolioAccessToken("token");
        NolioPersonalApp app = existingApp("cid");
        when(repository.findByUserId(USER_ID)).thenReturn(Optional.of(app));

        service.save(USER_ID, new SaveNolioPersonalAppRequest("cid", "rotated", null));
        verify(connectionService, never()).disconnect(USER_ID);
        assertEquals("rotated", app.getClientSecret());

        service.save(USER_ID, new SaveNolioPersonalAppRequest("other-cid", null, null));
        verify(connectionService).disconnect(USER_ID);
        assertEquals("rotated", app.getClientSecret(), "blank secret keeps the stored one");
    }

    @Test
    void delete_disconnectsAndRemovesTheApp() {
        user.setNolioAccessToken("token");
        NolioPersonalApp app = existingApp("cid");
        when(repository.findByUserId(USER_ID)).thenReturn(Optional.of(app));

        NolioPersonalAppResponse response = service.delete(USER_ID);

        verify(connectionService).disconnect(USER_ID);
        verify(repository).delete(app);
        assertFalse(response.configured());
    }

    private static NolioPersonalApp existingApp(String clientId) {
        NolioPersonalApp app = new NolioPersonalApp();
        app.setId("napp_x");
        app.setUserId(USER_ID);
        app.setClientId(clientId);
        app.setClientSecret("secret");
        return app;
    }
}
