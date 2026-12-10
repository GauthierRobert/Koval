package com.koval.trainingplannerbackend.club.session;

import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.recurring.RecurringSessionMaterializer;
import com.koval.trainingplannerbackend.pacing.dto.RouteCoordinate;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParseResult;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParser;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Optional;

@Service
public class SessionGpxService {

    private final ClubTrainingSessionRepository sessionRepository;
    private final ClubAuthorizationService authorizationService;
    private final GpxParser gpxParser;
    private final RecurringSessionMaterializer materializer;

    public SessionGpxService(ClubTrainingSessionRepository sessionRepository,
                             ClubAuthorizationService authorizationService,
                             GpxParser gpxParser,
                             RecurringSessionMaterializer materializer) {
        this.sessionRepository = sessionRepository;
        this.authorizationService = authorizationService;
        this.gpxParser = gpxParser;
        this.materializer = materializer;
    }

    public ClubTrainingSession uploadGpx(String userId, String clubId, String sessionId, MultipartFile file) {
        ClubTrainingSession session = materializer.resolveOrMaterializeInClub(sessionId, clubId);
        authorizeSessionModification(userId, clubId, session);
        try {
            byte[] gpxBytes = file.getBytes();
            GpxParseResult result = gpxParser.parseWithCoordinates(new java.io.ByteArrayInputStream(gpxBytes));
            session.setGpxData(gpxBytes);
            session.setGpxFileName(file.getOriginalFilename());
            session.setRouteCoordinates(result.routeCoordinates());
            return sessionRepository.save(session);
        } catch (java.io.IOException e) {
            throw new IllegalArgumentException("Failed to process GPX file: " + e.getMessage(), e);
        }
    }

    public ClubTrainingSession deleteGpx(String userId, String clubId, String sessionId) {
        ClubTrainingSession session = materializer.resolveOrMaterializeInClub(sessionId, clubId);
        authorizeSessionModification(userId, clubId, session);
        session.setGpxData(null);
        session.setGpxFileName(null);
        session.setRouteCoordinates(null);
        return sessionRepository.save(session);
    }

    public ResponseEntity<byte[]> getGpxDownload(String userId, String clubId, String sessionId) {
        authorizationService.requireActiveMember(userId, clubId);
        ClubTrainingSession session = materializer.resolveOrMaterializeInClub(sessionId, clubId);
        if (session.getGpxData() == null) {
            return ResponseEntity.notFound().build();
        }
        String filename = Optional.ofNullable(session.getGpxFileName()).orElse("route.gpx");
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .contentType(MediaType.APPLICATION_XML)
                .body(session.getGpxData());
    }

    /**
     * The session's route (empty without a GPX). Session lists leave routes out (up to a few thousand
     * points each), so clients fetch one when they show its map. Never materializes a recurring
     * occurrence.
     */
    public List<RouteCoordinate> getRoute(String userId, String clubId, String sessionId) {
        authorizationService.requireActiveMember(userId, clubId);
        ClubTrainingSession session = materializer.resolveInClub(sessionId, clubId);
        return Optional.ofNullable(session.getRouteCoordinates()).orElse(List.of());
    }

    private void authorizeSessionModification(String userId, String clubId, ClubTrainingSession session) {
        if (session.getCategory() == SessionCategory.OPEN && session.getCreatedBy().equals(userId)) {
            authorizationService.requireActiveMember(userId, clubId);
        } else {
            authorizationService.requireAdminOrCoach(userId, clubId);
        }
    }
}
