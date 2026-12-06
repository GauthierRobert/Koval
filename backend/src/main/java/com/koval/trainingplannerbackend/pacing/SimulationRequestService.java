package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.pacing.dto.SimulationRequestDto;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

/** Saved pacing inputs (race, discipline, profile, loops) so a simulation can be re-run later. */
@Service
public class SimulationRequestService {

    private final SimulationRequestRepository repository;

    public SimulationRequestService(SimulationRequestRepository repository) {
        this.repository = repository;
    }

    public SimulationRequestDto save(String userId, SimulationRequestDto dto) {
        if (dto.id() != null) {
            // Saving with an existing id overwrites that document — only allow it for the caller's own request.
            repository.findById(dto.id())
                    .filter(existing -> !userId.equals(existing.getUserId()))
                    .ifPresent(existing -> {
                        throw new ForbiddenOperationException("Not your simulation request");
                    });
        }
        SimulationRequest entity = new SimulationRequest();
        entity.setId(dto.id());
        entity.setUserId(userId);
        entity.setRaceId(dto.raceId());
        entity.setGoalId(dto.goalId());
        entity.setDiscipline(dto.discipline());
        entity.setAthleteProfile(dto.athleteProfile());
        entity.setBikeLoops(dto.bikeLoops());
        entity.setRunLoops(dto.runLoops());
        entity.setLabel(dto.label());
        entity.setCreatedAt(LocalDateTime.now());
        return SimulationRequestDto.from(repository.save(entity));
    }

    public List<SimulationRequestDto> list(String userId, String goalId) {
        List<SimulationRequest> results = (goalId != null && !goalId.isBlank())
                ? repository.findByUserIdAndGoalIdOrderByCreatedAtDesc(userId, goalId)
                : repository.findByUserIdOrderByCreatedAtDesc(userId);
        return results.stream().map(SimulationRequestDto::from).toList();
    }

    public void delete(String userId, String id) {
        SimulationRequest req = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("SimulationRequest", id));
        if (!userId.equals(req.getUserId())) {
            throw new ForbiddenOperationException("Not your simulation request");
        }
        repository.deleteById(id);
    }
}
