package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.training.TrainingAccessService;
import com.koval.trainingplannerbackend.training.TrainingService;
import com.koval.trainingplannerbackend.training.metrics.TrainingMetricsService;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * MCP tool adapter for Training CRUD operations.
 * Delegates to business services using SecurityUtils for auth context.
 *
 * <p>create/update take the workout fields as top-level parameters (no wrapper object: small models
 * mis-nest a deep {@code {"create": {...}}} payload) and build the verbose {@link McpTrainingInput}
 * internally, so validation and mapping stay in one place.</p>
 */
@Service
public class McpTrainingTools {

    private final TrainingService trainingService;
    private final TrainingAccessService trainingAccessService;
    private final TrainingMetricsService trainingMetricsService;
    private final McpTrainingMapper mcpTrainingMapper;

    public McpTrainingTools(TrainingService trainingService,
                            TrainingAccessService trainingAccessService,
                            TrainingMetricsService trainingMetricsService,
                            McpTrainingMapper mcpTrainingMapper) {
        this.trainingService = trainingService;
        this.trainingAccessService = trainingAccessService;
        this.trainingMetricsService = trainingMetricsService;
        this.mcpTrainingMapper = mcpTrainingMapper;
    }

    @Tool(description = """
            Query the user's training workouts by optional filters, with pagination. Trainings are
            cycling/running/swimming/triathlon workout plans with structured blocks (warmup, intervals,
            steady, ramps, cooldown). All filters are optional — pass null to skip a filter. When no
            filters are given this returns the most recent trainings. Returns summaries (id, title, sport,
            type, duration in minutes, estimated TSS, description).""")
    public List<McpTrainingSummary> queryTrainings(
            @ToolParam(required = false, description = "Title substring to match (case-insensitive). Null or empty = no title filter.") String query,
            @ToolParam(required = false, description = "Sport filter: CYCLING, RUNNING, SWIMMING, BRICK. Null = any sport.") String sport,
            @ToolParam(required = false, description = "Minimum duration in minutes. Null = no minimum.") Integer minDurationMin,
            @ToolParam(required = false, description = "Maximum duration in minutes. Null = no maximum.") Integer maxDurationMin,
            @ToolParam(required = false, description = "Maximum number of trainings to return (default 15, max 50)") Integer limit,
            @ToolParam(required = false, description = "Number of matching items to skip for pagination (default 0)") Integer offset) {
        String userId = SecurityUtils.getCurrentUserId();
        int effectiveLimit = (limit != null && limit > 0) ? Math.min(limit, 50) : 15;
        int effectiveOffset = (offset != null && offset >= 0) ? offset : 0;
        String q = (query != null && !query.isBlank()) ? query.toLowerCase() : null;
        String s = (sport != null && !sport.isBlank()) ? sport.toUpperCase() : null;
        return trainingService.listTrainingHeadersByUser(userId).stream()
                .filter(t -> q == null || (t.getTitle() != null && t.getTitle().toLowerCase().contains(q)))
                .filter(t -> s == null || (t.getSportType() != null && t.getSportType().name().equals(s)))
                .filter(t -> {
                    if (minDurationMin == null && maxDurationMin == null) return true;
                    Integer secs = t.getEstimatedDurationSeconds();
                    if (secs == null) return false;
                    int mins = secs / 60;
                    if (minDurationMin != null && mins < minDurationMin) return false;
                    if (maxDurationMin != null && mins > maxDurationMin) return false;
                    return true;
                })
                .skip(effectiveOffset)
                .limit(effectiveLimit)
                .map(McpTrainingSummary::from)
                .toList();
    }

    @Tool(description = "Get full details of a specific training workout by its ID. Returns the complete workout structure with all blocks, durations, intensities, and metadata.")
    public Training getTraining(
            @ToolParam(description = "The training ID") String trainingId) {
        String userId = SecurityUtils.getCurrentUserId();
        Training training = trainingService.getTrainingById(trainingId);
        trainingAccessService.verifyAccess(userId, training);
        return training;
    }

    private static final String BLOCKS_DOC = """
             Each block is either a leaf (type + durationSeconds OR distanceMeters + label + intensityTarget, \
            or intensityStart/intensityEnd for RAMP) or a set (repetitions + elements + optional rest). \
            Block types: WARMUP, STEADY, INTERVAL, COOLDOWN, RAMP, FREE, PAUSE, TRANSITION. Intensities are \
            % of FTP (cycling), of threshold pace speed (running) or of CSS speed (swimming). For sets, \
            restDurationSeconds and restIntensity follow the manual builder: null/0 duration = no rest; \
            duration > 0 with null/0 intensity = passive rest; duration > 0 with intensity > 0 = active rest \
            at that %. Rest is inserted BETWEEN repetitions only (3 reps = 2 rests). Example 3x12min @90% with \
            4min @55% between: {"repetitions":3,"restDurationSeconds":240,"restIntensity":55,"elements":\
            [{"type":"INTERVAL","durationSeconds":720,"label":"Sweet spot","intensityTarget":90}]}""";

    @Tool(description = "Create a structured training workout in the user's library and return its id, "
            + "duration and estimated TSS. Pass the fields directly (no wrapper object)." + BLOCKS_DOC)
    public Object createTraining(
            @ToolParam(description = "Sport: CYCLING, RUNNING, SWIMMING, or BRICK") String sportType,
            @ToolParam(description = "Workout title") String title,
            @ToolParam(description = "Ordered workout blocks (leaf blocks or sets), see tool description") List<McpWorkoutElementInput> blocks,
            @ToolParam(required = false, description = "Free-text description / goal (optional)") String description,
            @ToolParam(required = false, description = "Training type (optional, default MIXED): VO2MAX, THRESHOLD, SWEET_SPOT, ENDURANCE, SPRINT, RECOVERY, MIXED, TEST") String trainingType,
            @ToolParam(required = false, description = "Zone system ID for zone labels (optional; defaults to the user's default for the sport)") String zoneSystemId,
            @ToolParam(required = false, description = "Coach only: personal coach group IDs to share the workout with (optional)") List<String> groupIds) {
        McpTrainingInput create = new McpTrainingInput(sportType, title, description, trainingType, null,
                zoneSystemId, blocks, groupIds);
        String validationError = McpTrainingMapper.validate(create);
        if (validationError != null) return validationError;
        String userId = SecurityUtils.getCurrentUserId();
        Training training = mcpTrainingMapper.mapToEntity(create);
        return McpTrainingSummary.from(trainingService.createTraining(training, userId));
    }

    @Tool(description = "Update a training workout you own (or one of your athletes' when you are their coach). "
            + "Only the fields you pass change; omit the rest. Passing blocks REPLACES the whole block list, so "
            + "send the complete new structure (read it first with getTraining). The sport cannot be changed. "
            + "Returns the updated summary with recomputed duration and TSS." + BLOCKS_DOC)
    public Object updateTraining(
            @ToolParam(description = "ID of the training to update") String trainingId,
            @ToolParam(required = false, description = "New title (optional)") String title,
            @ToolParam(required = false, description = "New description (optional)") String description,
            @ToolParam(required = false, description = "New training type (optional): VO2MAX, THRESHOLD, SWEET_SPOT, ENDURANCE, SPRINT, RECOVERY, MIXED, TEST") String trainingType,
            @ToolParam(required = false, description = "Complete replacement block list (optional)") List<McpWorkoutElementInput> blocks,
            @ToolParam(required = false, description = "New zone system ID (optional)") String zoneSystemId) {
        if (trainingId == null || trainingId.isBlank()) return "Error: trainingId is required.";
        if (title == null && description == null && trainingType == null && blocks == null && zoneSystemId == null) {
            return "Error: pass at least one field to change.";
        }
        if (title != null && title.isBlank()) return "Error: title cannot be blank.";
        if (blocks != null) {
            String err = McpTrainingMapper.validateBlocks(blocks);
            if (err != null) return err;
        }
        String userId = SecurityUtils.getCurrentUserId();
        Training existing = trainingAccessService.loadWritable(userId, trainingId);

        Training updates = mcpTrainingMapper.mapToEntity(new McpTrainingInput(
                existing.getSportType() != null ? existing.getSportType().name() : null,
                title, description, trainingType, null, zoneSystemId, null, null));
        // mapToEntity fills defaults; null them so the partial update leaves those fields alone.
        updates.setSportType(null);
        updates.setGroupIds(null);
        updates.setTrainingType(trainingType == null ? null : updates.getTrainingType());
        updates.setBlocks(blocks == null ? null : mcpTrainingMapper.mapBlocks(blocks));
        return McpTrainingSummary.from(trainingService.updateTraining(trainingId, updates, userId));
    }

    @Tool(description = "Delete a training workout by ID. Only the creator can delete their own trainings.")
    public String deleteTraining(
            @ToolParam(description = "The training ID to delete") String trainingId) {
        String userId = SecurityUtils.getCurrentUserId();
        Training existing = trainingService.getTrainingById(trainingId);
        trainingAccessService.verifyWriteAccess(userId, existing);
        String title = existing.getTitle();
        trainingService.deleteTraining(trainingId);
        return "Deleted training: " + title;
    }

    public record TrainingMetricsEstimate(String trainingId, String title, Integer estimatedTss,
                                           Double estimatedIf, Integer estimatedDurationSeconds,
                                           Integer estimatedDistance) {}

    /** Richer summary for MCP consumers who don't have system prompt context. */
    public record McpTrainingSummary(String id, String title, String sport, String type,
                                     Integer durationMinutes, Integer estimatedTss,
                                     String description) {
        public static McpTrainingSummary from(Training t) {
            return new McpTrainingSummary(
                    t.getId(), t.getTitle(),
                    t.getSportType() != null ? t.getSportType().name() : null,
                    t.getTrainingType() != null ? t.getTrainingType().name() : null,
                    t.getEstimatedDurationSeconds() != null ? t.getEstimatedDurationSeconds() / 60 : null,
                    t.getEstimatedTss(),
                    t.getDescription());
        }
    }
}
