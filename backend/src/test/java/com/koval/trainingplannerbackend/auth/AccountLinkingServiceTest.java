package com.koval.trainingplannerbackend.auth;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AccountLinkingServiceTest {

    @Mock
    private UserRepository userRepository;
    @Mock
    private UserService userService;
    @Mock
    private AliasGenerator aliasGenerator;

    private AccountLinkingService service;

    @BeforeEach
    void setUp() {
        service = new AccountLinkingService(userRepository, userService, aliasGenerator);
        lenient().when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private User existing(String id) {
        User u = new User();
        u.setId(id);
        return u;
    }

    @Nested
    class FindOrCreateFromStrava {

        @Test
        void existingByStravaId_updatesTokens() {
            User existing = existing("u1");
            existing.setStravaId("strava-1");
            when(userRepository.findByStravaId("strava-1")).thenReturn(Optional.of(existing));

            User result = service.findOrCreateFromStrava("strava-1", "John", "pic.png",
                    "access", "refresh", 1234L, "j@e.com");

            assertEquals("u1", result.getId());
            assertEquals("access", result.getStravaAccessToken());
            assertEquals("refresh", result.getStravaRefreshToken());
            assertEquals(1234L, result.getStravaTokenExpiresAt());
            assertNotNull(result.getLastLogin());
            verify(userRepository, never()).findByEmail(any());
        }

        @Test
        void noStravaMatch_emailMatchesExistingUser_doesNotLink() {
            // The Strava-reported email is not a verified identity: matching on it would let anyone
            // whose Strava profile shows the victim's address sign in to the victim's account.
            when(userRepository.findByStravaId("strava-2")).thenReturn(Optional.empty());

            User result = service.findOrCreateFromStrava("strava-2", "John", "pic",
                    "a", "r", 0L, "shared@e.com");

            assertNotEquals("g1", result.getId());
            assertEquals("strava-2", result.getStravaId());
            assertEquals(Boolean.FALSE, result.getEmailVerified());
            verify(userRepository, never()).findByEmail(any());
        }

        @Test
        void noMatchAtAll_createsNewAthlete() {
            when(userRepository.findByStravaId("strava-3")).thenReturn(Optional.empty());

            User result = service.findOrCreateFromStrava("strava-3", "Jane", "p",
                    "a", "r", 100L, "new@e.com");

            assertEquals("strava-3", result.getStravaId());
            assertEquals(AuthProvider.STRAVA, result.getAuthProvider());
            assertEquals(UserRole.ATHLETE, result.getRole());
            assertTrue(result.getNeedsOnboarding());
            assertEquals("new@e.com", result.getEmail());
        }

        @Test
        void blankEmail_skipsEmailReconciliation() {
            when(userRepository.findByStravaId("strava-4")).thenReturn(Optional.empty());

            service.findOrCreateFromStrava("strava-4", "X", null, "a", "r", 0L, "   ");

            verify(userRepository, never()).findByEmail(any());
        }
    }

    @Nested
    class FindOrCreateFromGoogle {

        @Test
        void existingByGoogleId_updatesProfile() {
            User existing = existing("u1");
            existing.setGoogleId("google-1");
            when(userRepository.findByGoogleId("google-1")).thenReturn(Optional.of(existing));

            User result = service.findOrCreateFromGoogle("google-1", "New Name", "n@e.com", "newpic");

            assertEquals("New Name", result.getDisplayName());
            assertEquals("n@e.com", result.getEmail());
            assertEquals("newpic", result.getProfilePicture());
        }

        @Test
        void verifiedEmail_matchesVerifiedExistingUser_linksGoogleToExisting() {
            User verifiedUser = existing("s1");
            verifiedUser.setStravaId("strava-x");
            verifiedUser.setEmail("shared@e.com");
            verifiedUser.setEmailVerified(true);
            when(userRepository.findByGoogleId("google-2")).thenReturn(Optional.empty());
            when(userRepository.findByEmail("shared@e.com")).thenReturn(Optional.of(verifiedUser));

            User result = service.findOrCreateFromGoogle("google-2", "John", "shared@e.com", "p", true);

            assertEquals("s1", result.getId());
            assertEquals("google-2", result.getGoogleId());
            assertEquals("strava-x", result.getStravaId());
        }

        @Test
        void verifiedEmail_matchesUnverifiedExistingUser_createsSeparateAccount() {
            User unverified = existing("s1");
            unverified.setEmail("shared@e.com");
            when(userRepository.findByGoogleId("google-5")).thenReturn(Optional.empty());
            when(userRepository.findByEmail("shared@e.com")).thenReturn(Optional.of(unverified));

            User result = service.findOrCreateFromGoogle("google-5", "John", "shared@e.com", "p", true);

            assertNotEquals("s1", result.getId());
            assertEquals("google-5", result.getGoogleId());
            assertEquals(Boolean.TRUE, result.getEmailVerified());
        }

        @Test
        void unverifiedGoogleEmail_neverReconciles() {
            when(userRepository.findByGoogleId("google-6")).thenReturn(Optional.empty());

            User result = service.findOrCreateFromGoogle("google-6", "John", "shared@e.com", "p", false);

            assertEquals("google-6", result.getGoogleId());
            verify(userRepository, never()).findByEmail(any());
        }

        @Test
        void noMatch_createsNewGoogleAthlete() {
            when(userRepository.findByGoogleId("google-3")).thenReturn(Optional.empty());
            when(userRepository.findByEmail("new@e.com")).thenReturn(Optional.empty());

            User result = service.findOrCreateFromGoogle("google-3", "Jane", "new@e.com", "p", true);

            assertEquals(AuthProvider.GOOGLE, result.getAuthProvider());
            assertEquals(UserRole.ATHLETE, result.getRole());
            assertTrue(result.getNeedsOnboarding());
        }
    }

    @Nested
    class LinkAccounts {

        @Test
        void linkStrava_failsWhenStravaAlreadyLinkedToOther() {
            User other = existing("other");
            other.setStravaId("s-1");
            when(userRepository.findByStravaId("s-1")).thenReturn(Optional.of(other));

            assertThrows(IllegalStateException.class,
                    () -> service.linkStrava("me", "s-1", "a", "r", 0L));

            verify(userRepository, never()).save(any());
        }

        @Test
        void linkStrava_succeedsForOwnAccount() {
            User me = existing("me");
            me.setStravaId("s-1");
            when(userRepository.findByStravaId("s-1")).thenReturn(Optional.of(me));
            when(userService.getUserById("me")).thenReturn(me);

            User result = service.linkStrava("me", "s-1", "a", "r", 9L);

            assertEquals("a", result.getStravaAccessToken());
            assertEquals(9L, result.getStravaTokenExpiresAt());
        }

        @Test
        void linkStrava_succeedsWhenNotPreviouslyLinked() {
            User me = existing("me");
            when(userRepository.findByStravaId("s-new")).thenReturn(Optional.empty());
            when(userService.getUserById("me")).thenReturn(me);

            User result = service.linkStrava("me", "s-new", "a", "r", 9L);

            assertEquals("s-new", result.getStravaId());
        }

        @Test
        void linkGoogle_failsWhenAlreadyLinkedToOther() {
            User other = existing("other");
            other.setGoogleId("g-1");
            when(userRepository.findByGoogleId("g-1")).thenReturn(Optional.of(other));

            assertThrows(IllegalStateException.class,
                    () -> service.linkGoogle("me", "g-1", "e@e.com"));
        }

        @Test
        void linkGarmin_failsWhenAlreadyLinkedToOther() {
            User other = existing("other");
            other.setGarminUserId("garmin-1");
            when(userRepository.findByGarminUserId("garmin-1")).thenReturn(Optional.of(other));

            assertThrows(IllegalStateException.class,
                    () -> service.linkGarmin("me", "garmin-1", "tok", "refresh", 1L));
        }

        @Test
        void linkGarmin_storesOAuth2TokensAndDropsLegacySecret() {
            User me = existing("me");
            me.setGarminAccessTokenSecret("legacy-oauth1-secret");
            when(userRepository.findByGarminUserId("garmin-1")).thenReturn(Optional.empty());
            when(userService.getUserById("me")).thenReturn(me);
            when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

            User result = service.linkGarmin("me", "garmin-1", "at", "rt", 123L);

            assertEquals("garmin-1", result.getGarminUserId());
            assertEquals("at", result.getGarminAccessToken());
            assertEquals("rt", result.getGarminRefreshToken());
            assertEquals(123L, result.getGarminTokenExpiresAt());
            assertNull(result.getGarminAccessTokenSecret());
        }

        @Test
        void linkCoros_failsWhenAlreadyLinkedToOther() {
            User other = existing("other");
            other.setCorosOpenId("open-1");
            when(userRepository.findByCorosOpenId("open-1")).thenReturn(Optional.of(other));

            assertThrows(IllegalStateException.class,
                    () -> service.linkCoros("me", "open-1", "tok", "refresh", 1L));
        }

        @Test
        void unlinkCoros_clearsAllCorosFields() {
            User me = existing("me");
            me.setCorosOpenId("open-1");
            me.setCorosAccessToken("at");
            me.setCorosRefreshToken("rt");
            me.setCorosTokenExpiresAt(1L);
            when(userService.getUserById("me")).thenReturn(me);
            when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

            User result = service.unlinkCoros("me");

            assertNull(result.getCorosOpenId());
            assertNull(result.getCorosAccessToken());
            assertNull(result.getCorosRefreshToken());
            assertNull(result.getCorosTokenExpiresAt());
        }

        @Test
        void linkZwift_clearsTokensOnUnlink() {
            User me = existing("me");
            me.setZwiftUserId("zwift-1");
            me.setZwiftAccessToken("at");
            me.setZwiftRefreshToken("rt");
            when(userService.getUserById("me")).thenReturn(me);

            User result = service.unlinkZwift("me");

            assertNull(result.getZwiftUserId());
            assertNull(result.getZwiftAccessToken());
            assertNull(result.getZwiftRefreshToken());
        }
    }

    @Nested
    class UnlinkLogins {

        @Test
        void unlinkStrava_failsIfStravaIsOnlyLogin() {
            User me = existing("me");
            me.setStravaId("s-1");
            me.setGoogleId(null);
            when(userService.getUserById("me")).thenReturn(me);

            assertThrows(IllegalStateException.class, () -> service.unlinkStrava("me"));
            verify(userRepository, never()).save(any());
        }

        @Test
        void unlinkStrava_clearsFieldsAndSwitchesAuthProvider() {
            User me = existing("me");
            me.setStravaId("s-1");
            me.setGoogleId("g-1");
            me.setStravaAccessToken("a");
            me.setStravaRefreshToken("r");
            me.setStravaTokenExpiresAt(123L);
            me.setAuthProvider(AuthProvider.STRAVA);
            when(userService.getUserById("me")).thenReturn(me);

            User result = service.unlinkStrava("me");

            assertNull(result.getStravaId());
            assertNull(result.getStravaAccessToken());
            assertNull(result.getStravaRefreshToken());
            assertNull(result.getStravaTokenExpiresAt());
            assertEquals(AuthProvider.GOOGLE, result.getAuthProvider());
        }

        @Test
        void unlinkGoogle_failsIfGoogleIsOnlyLogin() {
            User me = existing("me");
            me.setGoogleId("g-1");
            me.setStravaId(null);
            when(userService.getUserById("me")).thenReturn(me);

            assertThrows(IllegalStateException.class, () -> service.unlinkGoogle("me"));
        }

        @Test
        void unlinkGoogle_switchesAuthProvider() {
            User me = existing("me");
            me.setGoogleId("g-1");
            me.setStravaId("s-1");
            me.setAuthProvider(AuthProvider.GOOGLE);
            when(userService.getUserById("me")).thenReturn(me);

            User result = service.unlinkGoogle("me");

            assertNull(result.getGoogleId());
            assertEquals(AuthProvider.STRAVA, result.getAuthProvider());
        }

        @Test
        void unlinkStrava_allowedWhenGarminIsAnotherLogin() {
            User me = existing("me");
            me.setStravaId("s-1");
            me.setGarminUserId("garmin-1");
            me.setAuthProvider(AuthProvider.STRAVA);
            when(userService.getUserById("me")).thenReturn(me);

            User result = service.unlinkStrava("me");

            assertNull(result.getStravaId());
            assertEquals(AuthProvider.GARMIN, result.getAuthProvider());
        }

        @Test
        void unlinkGarmin_failsIfGarminIsOnlyLogin() {
            User me = existing("me");
            me.setGarminUserId("garmin-1");
            when(userService.getUserById("me")).thenReturn(me);

            assertThrows(IllegalStateException.class, () -> service.unlinkGarmin("me"));
            verify(userRepository, never()).save(any());
        }

        @Test
        void unlinkGoogle_allowedWhenGarminIsAnotherLogin() {
            User me = existing("me");
            me.setGoogleId("g-1");
            me.setGarminUserId("garmin-1");
            me.setAuthProvider(AuthProvider.GOOGLE);
            when(userService.getUserById("me")).thenReturn(me);

            User result = service.unlinkGoogle("me");

            assertNull(result.getGoogleId());
            assertEquals(AuthProvider.GARMIN, result.getAuthProvider());
        }

        @Test
        void unlinkGarmin_clearsAllGarminFields() {
            User me = existing("me");
            me.setGarminUserId("garmin-1");
            me.setStravaId("s-1");
            me.setGarminAccessToken("at");
            me.setGarminAccessTokenSecret("ats");
            me.setGarminRefreshToken("rt");
            me.setGarminTokenExpiresAt(1L);
            me.setGarminAutoPushWorkouts(true);
            when(userService.getUserById("me")).thenReturn(me);

            ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
            when(userRepository.save(captor.capture())).thenAnswer(inv -> inv.getArgument(0));

            User result = service.unlinkGarmin("me");

            assertNull(result.getGarminUserId());
            assertNull(result.getGarminAccessToken());
            assertNull(result.getGarminAccessTokenSecret());
            assertNull(result.getGarminRefreshToken());
            assertNull(result.getGarminTokenExpiresAt());
            assertEquals(false, result.getGarminAutoPushWorkouts());
        }
    }

    @Nested
    class FindOrCreateFromNolio {

        @Test
        void existingByNolioUserId_appliesTokensAndKeepsAccount() {
            User existing = existing("u1");
            existing.setNolioUserId("usr_1");
            when(userRepository.findByNolioUserId("usr_1")).thenReturn(Optional.of(existing));

            User result = service.findOrCreateFromNolio("usr_1", "Jane",
                    u -> u.setNolioAccessToken("access"));

            assertEquals("u1", result.getId());
            assertEquals("access", result.getNolioAccessToken());
            assertNotNull(result.getLastLogin());
            verify(userRepository, times(1)).save(existing);
        }

        @Test
        void unknownNolioUser_createsAthleteNeedingOnboarding() {
            when(userRepository.findByNolioUserId("usr_2")).thenReturn(Optional.empty());

            User result = service.findOrCreateFromNolio("usr_2", " ",
                    u -> u.setNolioAccessToken("access"));

            assertEquals("usr_2", result.getNolioUserId());
            assertEquals(AuthProvider.NOLIO, result.getAuthProvider());
            assertEquals("Nolio athlete", result.getDisplayName());
            assertEquals(UserRole.ATHLETE, result.getRole());
            assertTrue(result.getNeedsOnboarding());
            assertEquals("access", result.getNolioAccessToken());
            verify(userRepository, never()).findByEmail(any());
        }
    }
}
