package com.koval.trainingplannerbackend.integration.coros;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import com.koval.trainingplannerbackend.training.history.SessionFitFileService;
import com.koval.trainingplannerbackend.training.history.SessionService;
import com.koval.trainingplannerbackend.training.history.fit.FitFileStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CorosActivitySyncServiceTest {

    private CorosOAuthService oauthService;
    private CorosApiClient apiClient;
    private CompletedSessionRepository sessionRepository;
    private SessionService sessionService;
    private FitFileStore fitFileStore;
    private UserRepository userRepository;
    private CorosActivitySyncService service;
    private User user;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        oauthService = mock(CorosOAuthService.class);
        apiClient = mock(CorosApiClient.class);
        sessionRepository = mock(CompletedSessionRepository.class);
        sessionService = mock(SessionService.class);
        fitFileStore = mock(FitFileStore.class);
        userRepository = mock(UserRepository.class);
        service = new CorosActivitySyncService(oauthService, apiClient, sessionRepository, sessionService,
                mock(SessionFitFileService.class), fitFileStore, userRepository);
        user = new User();
        user.setId("u1");
        user.setCorosOpenId("open-1");
        user.setCorosAccessToken("at");
        when(oauthService.ensureValidToken(user)).thenReturn("at");
        when(userRepository.findById("u1")).thenReturn(Optional.of(user));
        when(sessionService.importInBulk(eq("u1"), any())).thenAnswer(inv -> ((Supplier<?>) inv.getArgument(1)).get());
        when(sessionService.saveSession(any(), eq("u1"), anyBoolean())).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void history_importsNewRecordsAndSkipsKnownOnes() {
        CompletedSession known = new CompletedSession();
        known.setCorosActivityId("L1");
        when(sessionRepository.findCorosActivityIdsByUserId("u1")).thenReturn(List.of(known));
        when(apiClient.listActivities(eq("at"), eq("open-1"), any(), any())).thenReturn(List.of(
                Map.of("labelId", "L1", "mode", 8),
                Map.of("labelId", "L2", "mode", 9, "startTime", 1_700_000_000, "totalTime", 3600,
                        "distance", 40000, "fitUrl", "https://oss.coros.com/fit/L2.fit"),
                Map.of("labelId", "bad id!", "mode", 9)));
        when(apiClient.downloadFit("https://oss.coros.com/fit/L2.fit")).thenReturn(Optional.of(new byte[]{1}));

        CorosActivitySyncService.SyncResult result = service.importHistory("u1");

        assertThat(result).isEqualTo(new CorosActivitySyncService.SyncResult(3, 1, 1, 1));
        verify(sessionService).saveSession(argThat(s -> "L2".equals(s.getCorosActivityId())
                && "CYCLING".equals(s.getSportType()) && s.getTotalDurationSeconds() == 3600), eq("u1"), eq(false));
        verify(fitFileStore).store(any(), any());
        assertThat(user.getCorosLastSyncAt()).isNotNull();
    }

    @Test
    void push_alreadyImported_isSkipped() {
        when(sessionRepository.existsByCorosActivityId("L1")).thenReturn(true);

        service.importPushedActivity(user, Map.of("labelId", "L1"));

        verify(sessionService, never()).saveSession(any(), anyString(), anyBoolean());
    }

    @Test
    void mapper_mapsCorosSportModes() {
        assertThat(CorosActivityMapper.sportType(8)).isEqualTo("RUNNING");
        assertThat(CorosActivityMapper.sportType("9")).isEqualTo("CYCLING");
        assertThat(CorosActivityMapper.sportType(10)).isEqualTo("SWIMMING");
        assertThat(CorosActivityMapper.sportType(99)).isEqualTo("OTHER");
        assertThat(CorosActivityMapper.sportType(null)).isEqualTo("OTHER");
    }

    @Test
    void fitUrl_mustBeHttpsOnCorosDomain() {
        CorosApiClient client = new CorosApiClient("https://open.coros.com", "coros.com");
        assertThat(client.isCorosUrl("https://oss.coros.com/fit/a.fit")).isTrue();
        assertThat(client.isCorosUrl("https://coros.com/a.fit")).isTrue();
        assertThat(client.isCorosUrl("http://oss.coros.com/a.fit")).isFalse();
        assertThat(client.isCorosUrl("https://evilcoros.com/a.fit")).isFalse();
        assertThat(client.isCorosUrl("https://coros.com.evil.example/a.fit")).isFalse();
        assertThat(client.isCorosUrl("https://x@oss.coros.com/a.fit")).isFalse();
    }

    @Test
    void webhook_rejectsBadCredentialsAndImportsValidPush() {
        CorosActivitySyncService sync = mock(CorosActivitySyncService.class);
        when(userRepository.findByCorosOpenId("open-1")).thenReturn(Optional.of(user));
        when(oauthService.isValidWebhookCredentials("cid", "csecret")).thenReturn(true);
        CorosWebhookController controller = new CorosWebhookController(oauthService, sync, userRepository, new ObjectMapper());
        byte[] body = "{\"sportDataList\":[{\"openId\":\"open-1\",\"labelId\":\"L9\",\"mode\":8}]}"
                .getBytes(StandardCharsets.UTF_8);

        assertThat(controller.receive("cid", "wrong", body).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(sync, after(300).never()).importPushedActivity(any(), any());

        var response = controller.receive("cid", "csecret", body);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("result", "0000");
        verify(sync, timeout(2000)).importPushedActivity(eq(user), argThat(m -> "L9".equals(m.get("labelId"))));
    }
}
