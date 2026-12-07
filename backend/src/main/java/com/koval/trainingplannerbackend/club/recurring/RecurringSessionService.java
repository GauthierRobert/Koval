package com.koval.trainingplannerbackend.club.recurring;

import com.koval.trainingplannerbackend.club.activity.ClubActivityService;
import com.koval.trainingplannerbackend.club.activity.ClubActivityType;
import com.koval.trainingplannerbackend.club.dto.CreateRecurringSessionRequest;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSessionRepository;
import com.koval.trainingplannerbackend.club.session.SessionCategory;
import com.koval.trainingplannerbackend.club.session.SessionPropertyMapper;
import com.koval.trainingplannerbackend.club.session.SessionTrainingLinkService;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.springframework.stereotype.Service;

import com.koval.trainingplannerbackend.training.model.Training;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Service
public class RecurringSessionService {

    private final RecurringSessionTemplateRepository templateRepository;
    private final ClubTrainingSessionRepository sessionRepository;
    private final ClubAuthorizationService authorizationService;
    private final ClubActivityService clubActivityService;
    private final SessionTrainingLinkService trainingLinkService;

    public RecurringSessionService(RecurringSessionTemplateRepository templateRepository,
                                   ClubTrainingSessionRepository sessionRepository,
                                   ClubAuthorizationService authorizationService,
                                   ClubActivityService clubActivityService,
                                   SessionTrainingLinkService trainingLinkService) {
        this.templateRepository = templateRepository;
        this.sessionRepository = sessionRepository;
        this.authorizationService = authorizationService;
        this.clubActivityService = clubActivityService;
        this.trainingLinkService = trainingLinkService;
    }

    public RecurringSessionTemplate createTemplate(String userId, String clubId,
                                                    CreateRecurringSessionRequest req) {
        SessionCategory cat = req.category() != null ? req.category() : SessionCategory.SCHEDULED;
        if (cat == SessionCategory.OPEN) {
            authorizationService.requireActiveMember(userId, clubId);
        } else {
            authorizationService.requireAdminOrCoach(userId, clubId);
        }

        // Every materialized session inherits the link, so the training is published to the club.
        Training linkedTraining = req.linkedTrainingId() == null ? null
                : trainingLinkService.requireLinkableTraining(userId, clubId, req.linkedTrainingId());

        RecurringSessionTemplate template = new RecurringSessionTemplate();
        template.setClubId(clubId);
        template.setCreatedBy(userId);
        template.setCreatedAt(LocalDateTime.now());
        SessionPropertyMapper.applyRequest(req, template);
        RecurringSessionTemplate saved = templateRepository.save(template);
        trainingLinkService.shareWithClub(linkedTraining, clubId);
        return saved;
    }

    public RecurringSessionTemplate updateTemplate(String userId, String templateId,
                                                    CreateRecurringSessionRequest req) {
        RecurringSessionTemplate template = templateRepository.findById(templateId)
                .orElseThrow(() -> new ResourceNotFoundException("Template not found"));
        authorizationService.requireAdminOrCoach(userId, template.getClubId());
        Training linkedTraining = null;
        if (req.linkedTrainingId() != null && !req.linkedTrainingId().equals(template.getLinkedTrainingId())) {
            linkedTraining = trainingLinkService.requireLinkableTraining(
                    userId, template.getClubId(), req.linkedTrainingId());
        }

        SessionPropertyMapper.applyRequest(req, template);
        RecurringSessionTemplate saved = templateRepository.save(template);
        trainingLinkService.shareWithClub(linkedTraining, template.getClubId());
        return saved;
    }

    public int cancelFutureInstances(String userId, String clubId, String templateId, String reason) {
        RecurringSessionTemplate template = templateRepository.findById(templateId)
                .orElseThrow(() -> new ResourceNotFoundException("Template not found"));
        if (!template.getClubId().equals(clubId)) {
            throw new ValidationException("Template does not belong to this club");
        }
        authorizationService.requireAdminOrCoach(userId, clubId);

        template.setActive(false);
        templateRepository.save(template);

        List<ClubTrainingSession> futureInstances = sessionRepository
                .findByRecurringTemplateIdAndScheduledAtAfter(templateId, LocalDateTime.now());
        List<ClubTrainingSession> toSave = new ArrayList<>();
        int cancelledCount = 0;
        for (ClubTrainingSession session : futureInstances) {
            if (!Boolean.TRUE.equals(session.getCancelled())) {
                session.setCancelled(true);
                session.setCancellationReason(reason);
                session.setCancelledAt(LocalDateTime.now());
                toSave.add(session);
                cancelledCount++;
            }
        }
        if (!toSave.isEmpty()) {
            sessionRepository.saveAll(toSave);
        }

        clubActivityService.emitActivity(clubId, ClubActivityType.RECURRING_SERIES_CANCELLED,
                userId, templateId, template.getTitle());

        return cancelledCount;
    }

    /**
     * Permanently removes a recurring template and all of its future materialized
     * instances from the database. Past instances are kept as a faithful record of
     * sessions that already happened. Returns the number of future instances deleted.
     */
    public int deleteTemplate(String userId, String clubId, String templateId) {
        RecurringSessionTemplate template = templateRepository.findById(templateId)
                .orElseThrow(() -> new ResourceNotFoundException("Template not found"));
        if (!template.getClubId().equals(clubId)) {
            throw new ValidationException("Template does not belong to this club");
        }
        authorizationService.requireAdminOrCoach(userId, clubId);

        List<ClubTrainingSession> futureInstances = sessionRepository
                .findByRecurringTemplateIdAndScheduledAtAfter(templateId, LocalDateTime.now());
        int deletedCount = futureInstances.size();
        if (!futureInstances.isEmpty()) {
            sessionRepository.deleteAll(futureInstances);
        }
        templateRepository.delete(template);

        clubActivityService.emitActivity(clubId, ClubActivityType.RECURRING_SERIES_CANCELLED,
                userId, templateId, template.getTitle());

        return deletedCount;
    }

    public List<RecurringSessionTemplate> listTemplates(String userId, String clubId) {
        authorizationService.requireActiveMember(userId, clubId);
        return templateRepository.findByClubIdWithoutGpxData(clubId);
    }

    /**
     * Apply template changes to materialized future instances only.
     * Past sessions are never modified — they remain a faithful record of what happened.
     */
    public void updateFutureInstances(String templateId) {
        RecurringSessionTemplate template = templateRepository.findById(templateId)
                .orElseThrow(() -> new ResourceNotFoundException("Template not found"));
        List<ClubTrainingSession> instances = sessionRepository
                .findByRecurringTemplateIdAndScheduledAtAfter(templateId, LocalDateTime.now());
        for (ClubTrainingSession session : instances) {
            SessionPropertyMapper.applyTemplate(template, session);
            if (template.getTimeOfDay() != null && session.getScheduledAt() != null) {
                session.setScheduledAt(session.getScheduledAt().toLocalDate().atTime(template.getTimeOfDay()));
            }
        }
        if (!instances.isEmpty()) {
            sessionRepository.saveAll(instances);
        }
    }
}
