package com.koval.trainingplannerbackend.integration.nolio;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.nolio.app.NolioCredentialsResolver;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioApiClient;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import org.springframework.stereotype.Service;

/**
 * Sign-in with Nolio (primary login): exchanges the authorization code, reads the athlete
 * from {@code GET me/} and finds or creates the Koval account bound to that {@code usr_...} id.
 * The tokens are stored at the same time, so the account is connected to Nolio right away.
 */
@Service
public class NolioLoginService {

    /** OAuth {@code state} prefix the frontend uses for the login flow (see utils/oauth-state.ts). */
    public static final String LOGIN_STATE = "login";

    private final NolioOAuthService oauthService;
    private final NolioCredentialsResolver credentialsResolver;
    private final NolioApiClient apiClient;
    private final AccountLinkingService accountLinkingService;

    public NolioLoginService(NolioOAuthService oauthService,
                             NolioCredentialsResolver credentialsResolver,
                             NolioApiClient apiClient,
                             AccountLinkingService accountLinkingService) {
        this.oauthService = oauthService;
        this.credentialsResolver = credentialsResolver;
        this.apiClient = apiClient;
        this.accountLinkingService = accountLinkingService;
    }

    public boolean isAvailable() {
        return oauthService.isConfigured();
    }

    /** Authorization URL for the login flow; the frontend replaces {@code state} with its own nonce. */
    public String authorizationUrl() {
        return oauthService.getAuthorizationUrl(LOGIN_STATE);
    }

    public User login(String code) {
        NolioOAuthService.NolioTokenResponse tokens = oauthService.exchangeCodeForToken(code);
        JsonNode me = apiClient.me(tokens.accessToken());
        String nolioUserId = me == null ? null : me.path("id").asText(null);
        if (nolioUserId == null) {
            throw new NolioApiClient.NolioApiException("Nolio me/ response carried no id", 502, null);
        }
        // Sign-in always runs on the shared app. A user linked through their own app keeps those
        // tokens: shared-app tokens could not be refreshed with their app's credentials.
        return accountLinkingService.findOrCreateFromNolio(nolioUserId, displayName(me), user -> {
            if (!credentialsResolver.hasPersonalApp(user.getId())) {
                oauthService.applyTokens(user, tokens);
            }
        });
    }

    /** Best-effort athlete name: Nolio's profile field names are not part of a stable contract. */
    static String displayName(JsonNode me) {
        String first = firstText(me, "first_name", "firstname");
        String last = firstText(me, "last_name", "lastname");
        String full = ((first != null ? first : "") + " " + (last != null ? last : "")).trim();
        if (!full.isEmpty()) return full;
        return firstText(me, "name", "display_name", "username");
    }

    private static String firstText(JsonNode node, String... fields) {
        for (String field : fields) {
            JsonNode value = node.path(field);
            if (value.isTextual() && !value.asText().isBlank()) return value.asText().trim();
        }
        return null;
    }
}
