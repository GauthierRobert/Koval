package com.koval.trainingplannerbackend.pacing;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.pacing.PacingGenerationService.GpxUpload;
import com.koval.trainingplannerbackend.pacing.dto.AthleteProfile;
import com.koval.trainingplannerbackend.pacing.dto.PacingContext;
import com.koval.trainingplannerbackend.pacing.dto.PacingPlanResponse;
import com.koval.trainingplannerbackend.pacing.dto.SimulationRequestDto;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;

@RestController
@RequestMapping("/api/pacing")
public class PacingController {

    private final PacingGenerationService generationService;
    private final PacingDefaultsService defaultsService;
    private final SimulationRequestService simulationRequestService;
    private final ObjectMapper objectMapper;

    public PacingController(PacingGenerationService generationService, PacingDefaultsService defaultsService,
                            SimulationRequestService simulationRequestService, ObjectMapper objectMapper) {
        this.generationService = generationService;
        this.defaultsService = defaultsService;
        this.simulationRequestService = simulationRequestService;
        this.objectMapper = objectMapper;
    }

    /**
     * Generate a pacing plan from GPX file(s) + athlete profile.
     * <p>
     * For BIKE or RUN: send a single "gpx" file (or "bikeGpx"/"runGpx").
     * For TRIATHLON: send "bikeGpx" + "runGpx" (separate courses).
     * SWIM requires no GPX.
     * Loop params replicate the course N times (e.g. 5x20km = 100km).
     */
    @PostMapping("/generate")
    public ResponseEntity<PacingPlanResponse> generatePacingPlan(
            @RequestParam(value = "gpx", required = false) MultipartFile gpxFile,
            @RequestParam(value = "bikeGpx", required = false) MultipartFile bikeGpxFile,
            @RequestParam(value = "runGpx", required = false) MultipartFile runGpxFile,
            @RequestParam("profile") String profileJson,
            @RequestParam(value = "discipline", defaultValue = "TRIATHLON") String discipline,
            @RequestParam(value = "bikeLoops", defaultValue = "1") int bikeLoops,
            @RequestParam(value = "runLoops", defaultValue = "1") int runLoops) throws IOException {
        AthleteProfile profile = parseProfile(profileJson);
        PacingPlanResponse plan = generationService.generateFromUpload(
                SecurityUtils.getCurrentUserId(), PacingDiscipline.parse(discipline),
                upload(gpxFile), upload(bikeGpxFile), upload(runGpxFile), profile, bikeLoops, runLoops);
        return ResponseEntity.ok(plan);
    }

    @PostMapping("/generate-from-race")
    public ResponseEntity<PacingPlanResponse> generateFromRace(@RequestBody GenerateFromRaceRequest request) {
        if (request.raceId() == null || request.raceId().isBlank()) {
            throw new ValidationException("raceId is required");
        }
        PacingPlanResponse plan = generationService.generateFromRace(
                SecurityUtils.getCurrentUserId(), request.raceId(), PacingDiscipline.parse(request.discipline()),
                request.profile(), request.bikeLoops(), request.runLoops());
        return ResponseEntity.ok(plan);
    }

    /** Default athlete profile from user settings; fatigue resistance comes from the athlete's FRI. */
    @GetMapping("/defaults")
    public ResponseEntity<AthleteProfile> getDefaults() {
        return ResponseEntity.ok(defaultsService.defaultProfile(SecurityUtils.getCurrentUserId()));
    }

    /** Where the defaults come from: FRI behind fatigue resistance and, for a dated race, race-day wind. */
    @GetMapping("/context")
    public ResponseEntity<PacingContext> getContext(@RequestParam(value = "raceId", required = false) String raceId) {
        return ResponseEntity.ok(defaultsService.context(SecurityUtils.getCurrentUserId(), raceId));
    }

    // ── Simulation Requests ─────────────────────────────────────────────

    @PostMapping("/simulation-requests")
    public ResponseEntity<SimulationRequestDto> saveSimulationRequest(@RequestBody SimulationRequestDto dto) {
        return ResponseEntity.ok(simulationRequestService.save(SecurityUtils.getCurrentUserId(), dto));
    }

    @GetMapping("/simulation-requests")
    public ResponseEntity<List<SimulationRequestDto>> listSimulationRequests(
            @RequestParam(value = "goalId", required = false) String goalId) {
        return ResponseEntity.ok(simulationRequestService.list(SecurityUtils.getCurrentUserId(), goalId));
    }

    @DeleteMapping("/simulation-requests/{id}")
    public ResponseEntity<Void> deleteSimulationRequest(@PathVariable String id) {
        simulationRequestService.delete(SecurityUtils.getCurrentUserId(), id);
        return ResponseEntity.noContent().build();
    }

    private AthleteProfile parseProfile(String profileJson) {
        try {
            return objectMapper.readValue(profileJson, AthleteProfile.class);
        } catch (Exception e) {
            throw new ValidationException("Invalid athlete profile JSON", "INVALID_PROFILE");
        }
    }

    private static GpxUpload upload(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) return null;
        return new GpxUpload(file.getBytes(), file.getOriginalFilename(), file.getContentType());
    }

    public record GenerateFromRaceRequest(
            String raceId,
            AthleteProfile profile,
            String discipline,
            int bikeLoops,
            int runLoops
    ) {
        public GenerateFromRaceRequest {
            if (bikeLoops <= 0) bikeLoops = 1;
            if (runLoops <= 0) runLoops = 1;
        }
    }
}
