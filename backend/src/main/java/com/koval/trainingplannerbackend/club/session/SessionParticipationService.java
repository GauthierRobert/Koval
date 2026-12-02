package com.koval.trainingplannerbackend.club.session;

import com.koval.trainingplannerbackend.club.Club;
import com.koval.trainingplannerbackend.club.ClubRepository;
import com.koval.trainingplannerbackend.club.activity.ClubActivityService;
import com.koval.trainingplannerbackend.club.activity.ClubActivityType;
import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.recurring.RecurringSessionMaterializer;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncPayloadResolver;
import com.koval.trainingplannerbackend.integration.sync.WorkoutSyncSourceType;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCancelledEvent;
import com.koval.trainingplannerbackend.integration.sync.events.WorkoutSyncCreatedEvent;
import com.koval.trainingplannerbackend.notification.NotificationService;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Service
public class SessionParticipationService {

    /** Bounded retries when a conditional update loses a race and the session state must be re-read. */
    private static final int MAX_ATTEMPTS = 5;

    private final SessionParticipantStore participantStore;
    private final ClubGroupRepository clubGroupRepository;
    private final ClubRepository clubRepository;
    private final NotificationService notificationService;
    private final ClubActivityService activityService;
    private final RecurringSessionMaterializer materializer;
    private final ApplicationEventPublisher eventPublisher;
    private final ClubAuthorizationService authorizationService;

    public SessionParticipationService(SessionParticipantStore participantStore,
                                       ClubGroupRepository clubGroupRepository,
                                       ClubRepository clubRepository,
                                       NotificationService notificationService,
                                       ClubActivityService activityService,
                                       RecurringSessionMaterializer materializer,
                                       ApplicationEventPublisher eventPublisher,
                                       ClubAuthorizationService authorizationService) {
        this.participantStore = participantStore;
        this.authorizationService = authorizationService;
        this.clubGroupRepository = clubGroupRepository;
        this.clubRepository = clubRepository;
        this.notificationService = notificationService;
        this.activityService = activityService;
        this.materializer = materializer;
        this.eventPublisher = eventPublisher;
    }

    public ClubTrainingSession joinSession(String userId, String sessionId) {
        ClubTrainingSession session = materializer.resolveOrMaterialize(sessionId);
        authorizationService.requireActiveMember(userId, session.getClubId());
        if (Boolean.TRUE.equals(session.getCancelled())) {
            throw new IllegalStateException("Cannot join a cancelled session");
        }
        if (session.getClubGroupId() != null && !session.getClubGroupId().isBlank()) {
            boolean inGroup = clubGroupRepository.findByClubIdAndMemberIdsContaining(session.getClubId(), userId)
                    .stream().anyMatch(g -> g.getId().equals(session.getClubGroupId()));
            if (!inGroup) {
                LocalDateTime openFrom = session.computeOpenToAllFrom();
                if (openFrom == null || LocalDateTime.now().isBefore(openFrom)) {
                    throw new IllegalStateException("This session is restricted to group members");
                }
            }
        }
        return registerAtomically(session, userId);
    }

    /**
     * Joins the session or, when full, the waiting list — via conditional single-document updates
     * so concurrent joins can neither exceed {@code maxParticipants} nor double-register a user.
     * Already-registered users get the current session back (idempotent).
     */
    private ClubTrainingSession registerAtomically(ClubTrainingSession session, String userId) {
        String sessionId = session.getId();
        for (int attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            if (session.getParticipantIds().contains(userId) || session.isOnWaitingList(userId)) {
                return session;
            }
            if (Boolean.TRUE.equals(session.getCancelled())) {
                throw new IllegalStateException("Cannot join a cancelled session");
            }
            if (!session.isFull()) {
                ClubTrainingSession joined = participantStore.tryAddParticipant(sessionId, userId);
                if (joined != null) {
                    activityService.emitActivity(joined.getClubId(), ClubActivityType.SESSION_JOINED, userId, sessionId, joined.getTitle());
                    publishJoinedIfLinked(joined, userId);
                    return joined;
                }
            } else {
                ClubTrainingSession waiting = participantStore.tryAddToWaitingList(sessionId, userId, LocalDateTime.now());
                if (waiting != null) {
                    activityService.emitActivity(waiting.getClubId(), ClubActivityType.WAITING_LIST_JOINED, userId, sessionId, waiting.getTitle());
                    return waiting;
                }
            }
            // Precondition changed concurrently (capacity, registration or cancellation): re-read and retry.
            session = reload(sessionId);
        }
        throw new IllegalStateException("Session is being updated concurrently, please retry");
    }

    public ClubTrainingSession cancelSessionParticipation(String userId, String sessionId) {
        String resolvedId = materializer.resolveOrMaterialize(sessionId).getId();
        ClubTrainingSession afterRemoval = participantStore.removeParticipant(resolvedId, userId);
        if (afterRemoval == null) {
            // Not a participant: drop a waiting-list entry if any (no promotion needed).
            ClubTrainingSession updated = participantStore.removeFromWaitingList(resolvedId, userId);
            if (updated == null) throw new ResourceNotFoundException("Session", resolvedId);
            return updated;
        }
        eventPublisher.publishEvent(new WorkoutSyncCancelledEvent(
                userId, WorkoutSyncSourceType.CLUB_SESSION,
                WorkoutSyncPayloadResolver.clubSessionSourceId(resolvedId, userId)));
        return promoteNextFromWaitingList(afterRemoval);
    }

    private void publishJoinedIfLinked(ClubTrainingSession session, String userId) {
        if (session.getEffectiveLinkedTrainings().isEmpty()) return;
        eventPublisher.publishEvent(new WorkoutSyncCreatedEvent(
                userId, WorkoutSyncSourceType.CLUB_SESSION,
                WorkoutSyncPayloadResolver.clubSessionSourceId(session.getId(), userId)));
    }

    /**
     * Promotes the first waitlisted user into the freed spot. The update only applies while that
     * user is still first in line and a spot is free, so a concurrent join/cancel cannot cause a
     * double promotion or overbooking.
     */
    private ClubTrainingSession promoteNextFromWaitingList(ClubTrainingSession session) {
        String sessionId = session.getId();
        for (int attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            if (session.getMaxParticipants() == null || session.getWaitingList().isEmpty() || session.isFull()) {
                return session;
            }
            String nextUserId = session.getWaitingList().getFirst().userId();
            ClubTrainingSession promoted = participantStore.tryPromoteHead(sessionId, nextUserId);
            if (promoted != null) {
                publishJoinedIfLinked(promoted, nextUserId);
                notifyPromoted(promoted, nextUserId);
                return promoted;
            }
            session = reload(sessionId);
        }
        return session;
    }

    private void notifyPromoted(ClubTrainingSession session, String promotedUserId) {
        notificationService.sendToUsers(
                List.of(promotedUserId),
                "You're In!",
                getClubName(session.getClubId()) + " — A spot opened in \"" + session.getTitle() + "\" (" + formatSessionDate(session) + "). You've been automatically added.",
                Map.of("type", "WAITING_LIST_PROMOTED",
                       "clubId", session.getClubId(),
                       "sessionId", session.getId()),
                "waitingListPromoted");
    }

    private ClubTrainingSession reload(String sessionId) {
        return participantStore.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Session", sessionId));
    }

    static int computeWaitingListPosition(ClubTrainingSession session, String userId) {
        for (int i = 0; i < session.getWaitingList().size(); i++) {
            if (session.getWaitingList().get(i).userId().equals(userId)) {
                return i + 1;
            }
        }
        return 0;
    }

    private String formatSessionDate(ClubTrainingSession session) {
        return session.getScheduledAt() != null
                ? session.getScheduledAt().format(SessionPropertyMapper.SESSION_DATE_FMT)
                : "";
    }

    private String getClubName(String clubId) {
        return clubRepository.findById(clubId).map(Club::getName).orElse("Club");
    }
}
