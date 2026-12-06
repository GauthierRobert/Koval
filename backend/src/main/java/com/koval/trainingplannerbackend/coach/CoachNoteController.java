package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.config.Provenance;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDateTime;
import java.util.List;

@RestController
@RequestMapping("/api/coach")
public class CoachNoteController {

    private final CoachNoteService noteService;

    public CoachNoteController(CoachNoteService noteService) {
        this.noteService = noteService;
    }

    @GetMapping("/athletes/{athleteId}/notes")
    public ResponseEntity<List<CoachNoteDto>> listForAthlete(
            @PathVariable String athleteId,
            @RequestParam(required = false) String sessionId,
            @RequestParam(required = false) Integer limit) {
        String userId = SecurityUtils.getCurrentUserId();
        List<CoachNoteDto> result = noteService.listForAthlete(userId, athleteId, sessionId, limit).stream()
                .map(CoachNoteDto::from)
                .toList();
        return ResponseEntity.ok(result);
    }

    /** Body of a note written from the web UI; {@code sessionId} optionally ties it to a session. */
    public record CoachNoteRequest(String body, String sessionId) {}

    @PostMapping("/athletes/{athleteId}/notes")
    public ResponseEntity<CoachNoteDto> create(@PathVariable String athleteId,
                                               @RequestBody CoachNoteRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        CoachNote note = noteService.append(userId, athleteId,
                request == null ? null : request.sessionId(),
                request == null ? null : request.body(),
                Provenance.web());
        return ResponseEntity.status(HttpStatus.CREATED).body(CoachNoteDto.from(note));
    }

    @PutMapping("/notes/{id}")
    public ResponseEntity<CoachNoteDto> update(@PathVariable String id, @RequestBody CoachNoteRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        CoachNote note = noteService.update(userId, id, request == null ? null : request.body());
        return ResponseEntity.ok(CoachNoteDto.from(note));
    }

    @DeleteMapping("/notes/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        String userId = SecurityUtils.getCurrentUserId();
        noteService.delete(userId, id);
        return ResponseEntity.noContent().build();
    }

    public record CoachNoteDto(
            String id,
            String coachId,
            String athleteId,
            String sessionId,
            String body,
            Provenance provenance,
            LocalDateTime createdAt,
            LocalDateTime updatedAt) {

        public static CoachNoteDto from(CoachNote n) {
            return new CoachNoteDto(
                    n.getId(), n.getCoachId(), n.getAthleteId(), n.getSessionId(),
                    n.getBody(), n.getProvenance(), n.getCreatedAt(), n.getUpdatedAt());
        }
    }
}
