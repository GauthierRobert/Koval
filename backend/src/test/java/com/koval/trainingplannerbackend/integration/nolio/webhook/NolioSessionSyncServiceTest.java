package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioOAuthService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.history.CompletedSessionRepository;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Events received through a user's own app may only touch that user's data. */
class NolioSessionSyncServiceTest {

    private final UserRepository users = mock(UserRepository.class);
    private final NolioSessionImportMapper mapper = mock(NolioSessionImportMapper.class);
    private final NolioActivityIngestService ingest = mock(NolioActivityIngestService.class);
    private final CompletedSessionRepository sessions = mock(CompletedSessionRepository.class);
    private final NolioSessionSyncService service = new NolioSessionSyncService(users, mapper, ingest, sessions);

    private static NolioWebhookEvent event(String json) {
        return NolioWebhookEvent.parse(json.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void deletionFromPersonalApp_onlyDeletesTheOwnersSessions() {
        CompletedSession own = session("owner");
        CompletedSession foreign = session("victim");
        when(sessions.findByNolioActivityId("trn_1")).thenReturn(List.of(own, foreign));

        service.handle(event("""
                {"id":"evt_1","type":"real.training.deleted","data":{"object":{"id":"trn_1","is_deleted":true}}}
                """).ownedBy("owner"));

        verify(sessions).delete(own);
        verify(sessions, never()).delete(foreign);
    }

    @Test
    void creationFromPersonalApp_forAnotherNolioUser_isIgnored() {
        User victim = new User();
        victim.setId("victim");
        victim.setNolioAccessToken("token");
        victim.setNolioApiVersion(NolioOAuthService.API_VERSION);
        when(users.findByNolioUserId("usr_victim")).thenReturn(Optional.of(victim));

        service.handle(event("""
                {"id":"evt_2","type":"real.training.created","data":{"object":{"id":"trn_2","user":"usr_victim"}}}
                """).ownedBy("owner"));

        verify(mapper, never()).map(any(), any());
        verify(ingest, never()).ingest(any(), any());
        verify(ingest, never()).ingestNotStored(any(), any());
    }

    private static CompletedSession session(String userId) {
        CompletedSession session = new CompletedSession();
        session.setUserId(userId);
        return session;
    }
}
