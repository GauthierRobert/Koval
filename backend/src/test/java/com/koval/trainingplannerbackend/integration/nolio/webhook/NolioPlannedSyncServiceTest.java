package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.coach.ScheduledWorkoutRepository;
import com.koval.trainingplannerbackend.integration.nolio.write.NolioApiClient;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncRecord;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncRecordRepository;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncSourceType;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncStatus;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Planned trainings the calendar auto-sync pushed come back as webhooks and must not be imported. */
class NolioPlannedSyncServiceTest {

    private final UserRepository users = mock(UserRepository.class);
    private final TrainingRepository trainings = mock(TrainingRepository.class);
    private final ScheduledWorkoutRepository schedules = mock(ScheduledWorkoutRepository.class);
    private final WorkoutSyncRecordRepository records = mock(WorkoutSyncRecordRepository.class);
    private final NolioPlannedSyncService service = new NolioPlannedSyncService(users, mock(NolioApiClient.class),
            mock(NolioPlannedTrainingImportMapper.class), trainings, schedules, records);

    private static NolioWebhookEvent event(String type, String object) {
        String json = "{\"id\":\"evt_1\",\"type\":\"" + type + "\",\"data\":{\"object\":" + object + "}}";
        return NolioWebhookEvent.parse(json.getBytes(StandardCharsets.UTF_8));
    }

    private WorkoutSyncRecord pushed() {
        WorkoutSyncRecord record = new WorkoutSyncRecord("a1", WorkoutSyncSourceType.SCHEDULED_WORKOUT, "sw1", "nolio");
        record.setExternalRef("ptrn_1");
        record.setStatus(WorkoutSyncStatus.SYNCED);
        when(records.findFirstByProviderIdAndExternalRef("nolio", "ptrn_1")).thenReturn(Optional.of(record));
        return record;
    }

    @Test
    void echoOfOurCalendarPush_isSkipped() {
        pushed();

        service.handle(event("planned.training.created", "{\"id\":\"ptrn_1\",\"user\":\"usr_1\"}"));

        verify(users, never()).findByNolioUserId(anyString());
        verify(trainings, never()).save(any());
    }

    @Test
    void ourPushDeletedInNolio_onlyDropsTheLink() {
        WorkoutSyncRecord record = pushed();

        service.handle(event("planned.training.deleted", "{\"id\":\"ptrn_1\",\"is_deleted\":true}"));

        assertNull(record.getExternalRef());
        assertEquals(WorkoutSyncStatus.DELETED, record.getStatus());
        verify(records).save(record);
        verify(trainings, never()).delete(any());
        verify(schedules, never()).deleteAll(any());
    }

    @Test
    void personalAppEvent_cannotTouchAnotherUsersRecord() {
        WorkoutSyncRecord record = pushed();

        service.handle(event("planned.training.deleted", "{\"id\":\"ptrn_1\",\"is_deleted\":true}").ownedBy("intruder"));

        assertEquals("ptrn_1", record.getExternalRef());
        verify(records, never()).save(any());
    }
}
