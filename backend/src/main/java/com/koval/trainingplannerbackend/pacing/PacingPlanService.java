package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.pacing.dto.PacingPlanResponse;
import com.koval.trainingplannerbackend.pacing.dto.SavePacingPlanRequest;
import com.koval.trainingplannerbackend.pacing.dto.SavedPacingPlanDto;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/** Saved pacing plans: owner-only save, list, reload, delete and CSV export. */
@Service
public class PacingPlanService {

    /** Bounds on a stored plan, far above a real course (a 180 km ride is ~900 segments). */
    static final int MAX_SEGMENTS = 20_000;
    static final int MAX_ROUTE_POINTS = 100_000;

    private final PacingPlanRepository repository;

    public PacingPlanService(PacingPlanRepository repository) {
        this.repository = repository;
    }

    public SavedPacingPlanDto save(String userId, SavePacingPlanRequest request) {
        PacingDiscipline discipline = PacingDiscipline.parse(request.discipline());
        validateSize(request.plan());

        PacingPlan entity = new PacingPlan();
        entity.setUserId(userId);
        entity.setLabel(request.label().trim());
        entity.setRaceId(request.raceId());
        entity.setGoalId(request.goalId());
        entity.setDiscipline(discipline.name());
        entity.setAthleteProfile(request.athleteProfile());
        entity.setBikeLoops(Optional.ofNullable(request.bikeLoops()).orElse(1));
        entity.setRunLoops(Optional.ofNullable(request.runLoops()).orElse(1));
        entity.setPlan(request.plan());
        entity.setCreatedAt(Instant.now());
        return SavedPacingPlanDto.from(repository.save(entity));
    }

    /** The caller's saved plans, newest first, with summaries only. */
    public List<SavedPacingPlanDto> list(String userId) {
        return repository.findSummariesByUserId(userId).stream().map(SavedPacingPlanDto::from).toList();
    }

    public SavedPacingPlanDto get(String userId, String id) {
        return SavedPacingPlanDto.from(loadOwned(userId, id));
    }

    public void delete(String userId, String id) {
        repository.delete(loadOwned(userId, id));
    }

    /** A rendered CSV export and the file name to download it as. */
    public record CsvExport(String fileName, String content) {}

    /** CSV export of a saved plan (one row per segment, swim summary as a single row). */
    public CsvExport exportCsv(String userId, String id) {
        PacingPlan plan = loadOwned(userId, id);
        return new CsvExport(fileName(plan.getLabel()), PacingPlanCsvExporter.toCsv(plan.getPlan()));
    }

    static String fileName(String label) {
        String slug = label == null ? "" : label.replaceAll("[^A-Za-z0-9_-]+", "-").replaceAll("(^-+|-+$)", "");
        return (slug.isEmpty() ? "pacing-plan" : slug) + ".csv";
    }

    /** Loads a plan the caller owns; another user's plan reads as not found so ids cannot be probed. */
    private PacingPlan loadOwned(String userId, String id) {
        return repository.findById(id)
                .filter(plan -> userId.equals(plan.getUserId()))
                .orElseThrow(() -> new ResourceNotFoundException("PacingPlan", id));
    }

    private static void validateSize(PacingPlanResponse plan) {
        int segments = size(plan.bikeSegments()) + size(plan.runSegments());
        int points = size(plan.bikeRouteCoordinates()) + size(plan.runRouteCoordinates());
        if (segments > MAX_SEGMENTS || points > MAX_ROUTE_POINTS) {
            throw new ValidationException("Pacing plan is too large to save", "PACING_PLAN_TOO_LARGE");
        }
    }

    private static int size(List<?> list) {
        return list == null ? 0 : list.size();
    }
}
