package com.koval.trainingplannerbackend.club.session;

import com.koval.trainingplannerbackend.club.group.ClubGroup;
import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.recurring.RecurringSessionMaterializer;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncPayloadResolver;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncSourceType;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCancelledEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCreatedEvent;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.TrainingService;
import com.koval.trainingplannerbackend.training.model.Training;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;

@Service
public class SessionTrainingLinkService {

    private static final Logger log = LoggerFactory.getLogger(SessionTrainingLinkService.class);

    private final ClubTrainingSessionRepository sessionRepository;
    private final ClubGroupRepository clubGroupRepository;
    private final ClubAuthorizationService authorizationService;
    private final TrainingService trainingService;
    private final TrainingAccessService trainingAccessService;
    private final RecurringSessionMaterializer materializer;
    private final ApplicationEventPublisher eventPublisher;

    public SessionTrainingLinkService(ClubTrainingSessionRepository sessionRepository,
                                      ClubGroupRepository clubGroupRepository,
                                      ClubAuthorizationService authorizationService,
                                      TrainingService trainingService,
                                      TrainingAccessService trainingAccessService,
                                      RecurringSessionMaterializer materializer,
                                      ApplicationEventPublisher eventPublisher) {
        this.sessionRepository = sessionRepository;
        this.clubGroupRepository = clubGroupRepository;
        this.authorizationService = authorizationService;
        this.trainingService = trainingService;
        this.trainingAccessService = trainingAccessService;
        this.materializer = materializer;
        this.eventPublisher = eventPublisher;
    }

    public ClubTrainingSession linkTrainingToSession(String userId, String clubId, String sessionId,
                                                       String trainingId, String clubGroupId) {
        authorizationService.requireAdminOrCoach(userId, clubId);
        ClubTrainingSession session = materializer.resolveOrMaterializeInClub(sessionId, clubId);
        if (Boolean.TRUE.equals(session.getCancelled())) {
            throw new IllegalStateException("Cannot link training to a cancelled session");
        }
        Training training = requireLinkableTraining(userId, clubId, trainingId);

        GroupLinkedTraining glt = new GroupLinkedTraining();
        glt.setClubGroupId(clubGroupId);
        glt.setTrainingId(trainingId);
        if (clubGroupId != null) {
            ClubGroup group = clubGroupRepository.findById(clubGroupId)
                    .filter(g -> clubId.equals(g.getClubId()))
                    .orElseThrow(() -> new ResourceNotFoundException("Group not found"));
            glt.setClubGroupName(group.getName());
        }
        glt.setTrainingTitle(training.getTitle());
        glt.setTrainingDescription(training.getDescription());

        // Add or replace entry for this group
        List<GroupLinkedTraining> list = session.getLinkedTrainings();
        if (list == null) {
            list = new ArrayList<>();
            session.setLinkedTrainings(list);
        }
        list.removeIf(existing -> Objects.equals(existing.getClubGroupId(), clubGroupId));
        list.add(glt);

        // Also set legacy field for backward compat when clubGroupId is null
        if (clubGroupId == null) {
            session.setLinkedTrainingId(trainingId);
            enrichFromLinkedTraining(session);
        }

        if (!isSharedWithClub(training, clubId)) {
            trainingService.addClubIdToTraining(trainingId, clubId);
        }
        ClubTrainingSession saved = sessionRepository.save(session);
        publishLinkChange(saved, true);
        return saved;
    }

    public ClubTrainingSession unlinkTrainingFromSession(String userId, String clubId, String sessionId,
                                                           String clubGroupId) {
        authorizationService.requireAdminOrCoach(userId, clubId);
        ClubTrainingSession session = materializer.resolveOrMaterializeInClub(sessionId, clubId);
        if (Boolean.TRUE.equals(session.getCancelled())) {
            throw new IllegalStateException("Cannot unlink training from a cancelled session");
        }

        List<GroupLinkedTraining> list = session.getLinkedTrainings();
        if (list != null) {
            list.removeIf(existing -> Objects.equals(clubGroupId, existing.getClubGroupId()));
        }

        // Also clear legacy fields when unlinking club-level entry
        if (clubGroupId == null) {
            session.setLinkedTrainingId(null);
            session.setLinkedTrainingTitle(null);
            session.setLinkedTrainingDescription(null);
        }

        ClubTrainingSession saved = sessionRepository.save(session);
        publishLinkChange(saved, false);
        return saved;
    }

    /**
     * Loads a training the caller may link to a session of {@code clubId}. The caller must be able
     * to read it; linking also shares the training with the whole club (adds the club id), which
     * mutates the training, so unless it is already shared with this club the caller must also
     * have write access (owner or owner's coach).
     */
    public Training requireLinkableTraining(String userId, String clubId, String trainingId) {
        Training training = trainingService.getTrainingById(trainingId);
        trainingAccessService.verifyAccess(userId, training);
        if (!isSharedWithClub(training, clubId)) {
            trainingAccessService.verifyWriteAccess(userId, training);
        }
        return training;
    }

    /**
     * Loads a training whose title/description may be copied onto a session: the caller must be
     * able to read it.
     */
    public Training requireReadableTraining(String userId, String trainingId) {
        Training training = trainingService.getTrainingById(trainingId);
        trainingAccessService.verifyAccess(userId, training);
        return training;
    }

    private static boolean isSharedWithClub(Training training, String clubId) {
        return training.getClubIds() != null && training.getClubIds().contains(clubId);
    }

    /**
     * Fan out a sync event to every participant when a linked training changes on a session.
     * Linking → {@code Created} (or {@code Updated} if a record already exists, both end up
     * doing the same upsert in the dispatcher); unlinking → {@code Cancelled}.
     */
    private void publishLinkChange(ClubTrainingSession session, boolean linked) {
        if (session.getParticipantIds() == null) return;
        for (String participantId : session.getParticipantIds()) {
            String sourceId = WorkoutSyncPayloadResolver.clubSessionSourceId(session.getId(), participantId);
            if (linked) {
                eventPublisher.publishEvent(new WorkoutSyncCreatedEvent(
                        participantId, WorkoutSyncSourceType.CLUB_SESSION, sourceId));
            } else {
                eventPublisher.publishEvent(new WorkoutSyncCancelledEvent(
                        participantId, WorkoutSyncSourceType.CLUB_SESSION, sourceId));
            }
        }
    }

    void enrichFromLinkedTraining(ClubTrainingSession session) {
        if (session.getLinkedTrainingId() == null) return;
        try {
            Training t = trainingService.getTrainingById(session.getLinkedTrainingId());
            session.setLinkedTrainingTitle(t.getTitle());
            session.setLinkedTrainingDescription(t.getDescription());
            if (session.getDurationMinutes() == null && t.getEstimatedDurationSeconds() != null) {
                session.setDurationMinutes(t.getEstimatedDurationSeconds() / 60);
            }
        } catch (IllegalArgumentException e) {
            // Training may have been deleted
        }
    }

    GroupLinkedTraining resolveUserLinkedTraining(ClubTrainingSession session, Set<String> userGroupIds) {
        List<GroupLinkedTraining> effective = session.getEffectiveLinkedTrainings();
        if (effective.isEmpty()) return null;
        // First: find entry matching user's group
        for (GroupLinkedTraining glt : effective) {
            if (glt.getClubGroupId() != null && userGroupIds.contains(glt.getClubGroupId())) {
                return glt;
            }
        }
        // Fall back: club-level entry (null clubGroupId)
        for (GroupLinkedTraining glt : effective) {
            if (glt.getClubGroupId() == null) {
                return glt;
            }
        }
        // Last resort: first entry
        return effective.getFirst();
    }
}
