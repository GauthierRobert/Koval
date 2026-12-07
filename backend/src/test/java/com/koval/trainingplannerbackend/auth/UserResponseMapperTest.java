package com.koval.trainingplannerbackend.auth;

import com.koval.trainingplannerbackend.integration.garmin.GarminOAuthService;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import com.koval.trainingplannerbackend.training.group.GroupService;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Connection status on /me is read from the stored tokens without decrypting them. */
class UserResponseMapperTest {

    /** A sealed value no configured key can open: decrypting it throws. */
    private static final String UNREADABLE = TokenCipher.PREFIX + "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

    private final GroupService groupService = mock(GroupService.class);
    private final UserResponseMapper mapper = new UserResponseMapper(groupService);

    @Test
    void connectedAccount_hasTokens_readsStoredFormWithoutDecrypting() {
        ConnectedAccount account = new ConnectedAccount();
        assertThat(account.hasAccessToken()).isFalse();
        assertThat(account.hasRefreshToken()).isFalse();

        ReflectionTestUtils.setField(account, "accessToken", UNREADABLE);
        ReflectionTestUtils.setField(account, "refreshToken", UNREADABLE);

        assertThat(account.hasAccessToken()).isTrue();
        assertThat(account.hasRefreshToken()).isTrue();
        assertThatThrownBy(account::getAccessToken).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void linkedAccounts_sealedTokens_reportedConnectedWithoutDecrypting() {
        User user = baseUser();
        user.updateConnectedAccount(IntegrationProvider.GARMIN, a -> {
            a.setExternalId("garmin-1");
            ReflectionTestUtils.setField(a, "refreshToken", UNREADABLE);
        });
        user.updateConnectedAccount(IntegrationProvider.NOLIO, a -> {
            a.setApiVersion(NolioOAuthService.API_VERSION);
            ReflectionTestUtils.setField(a, "accessToken", UNREADABLE);
        });

        Map<String, Boolean> linked = linkedAccounts(user);

        assertThat(linked.get("garmin")).isTrue();
        assertThat(linked.get("nolioWrite")).isTrue();
    }

    @Test
    void linkedAccounts_keepsConnectionConditions() {
        User user = baseUser();
        // Garmin OAuth 1.0a link: access token but no refresh token.
        user.updateConnectedAccount(IntegrationProvider.GARMIN, a -> {
            a.setExternalId("garmin-1");
            ReflectionTestUtils.setField(a, "accessToken", UNREADABLE);
        });
        // Nolio v1 tokens: no v2 marker.
        user.updateConnectedAccount(IntegrationProvider.NOLIO,
                a -> ReflectionTestUtils.setField(a, "accessToken", UNREADABLE));

        Map<String, Boolean> linked = linkedAccounts(user);

        assertThat(linked.get("garmin")).isFalse();
        assertThat(linked.get("nolioWrite")).isFalse();
        assertThat(GarminOAuthService.isConnected(baseUser())).isFalse();
        assertThat(NolioOAuthService.isConnected(baseUser())).isFalse();
    }

    private User baseUser() {
        User user = new User();
        user.setId("u1");
        user.setRole(UserRole.ATHLETE);
        when(groupService.getGroupsForAthlete("u1")).thenReturn(List.of());
        return user;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Boolean> linkedAccounts(User user) {
        return (Map<String, Boolean>) mapper.userToMap(user).get("linkedAccounts");
    }
}
