package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.auth.threshold.ThresholdHistoryService;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * MCP tool adapter for user profile information: reference values and their dated history.
 */
@Service
public class McpProfileTools {

    private final UserService userService;
    private final ThresholdHistoryService thresholdHistoryService;
    private final McpAccessResolver accessResolver;

    public McpProfileTools(UserService userService, ThresholdHistoryService thresholdHistoryService,
                           McpAccessResolver accessResolver) {
        this.userService = userService;
        this.thresholdHistoryService = thresholdHistoryService;
        this.accessResolver = accessResolver;
    }

    @Tool(description = "Update the user's training reference values — FTP (watts), body weight (kg), running threshold pace (sec/km), swim CSS (sec/100m) and heart-rate references (max HR, LTHR = lactate threshold heart rate, resting HR, all in bpm). These drive TSS/IF, power-to-weight and heart-rate zone calculations; every changed value is added to the threshold history (see getThresholdHistory). Pass only the fields to change; omit (null) the rest. At least one field is required.")
    public UserProfile updateProfile(
            @ToolParam(required = false, description = "FTP (Functional Threshold Power) in watts; typical 100-400. Null = unchanged.") Integer ftp,
            @ToolParam(required = false, description = "Body weight in kilograms (1-300). Null = unchanged.") Integer weightKg,
            @ToolParam(required = false, description = "Running threshold pace in seconds per kilometer (e.g. 4:10/km = 250). Null = unchanged.") Integer thresholdPaceSecPerKm,
            @ToolParam(required = false, description = "Swim Critical Swim Speed in seconds per 100m (e.g. 1:35/100m = 95). Null = unchanged.") Integer swimCssSecPer100m,
            @ToolParam(required = false, description = "Maximum heart rate in bpm (25-250). Null = unchanged.") Integer maxHr,
            @ToolParam(required = false, description = "Lactate threshold heart rate (LTHR) in bpm (25-250). Null = unchanged.") Integer lthr,
            @ToolParam(required = false, description = "Resting heart rate in bpm (25-250). Null = unchanged.") Integer restingHr) {
        if (ftp == null && weightKg == null && thresholdPaceSecPerKm == null && swimCssSecPer100m == null
                && maxHr == null && lthr == null && restingHr == null) {
            throw new IllegalArgumentException("Provide at least one field to update (ftp, weightKg, thresholdPaceSecPerKm, swimCssSecPer100m, maxHr, lthr, restingHr).");
        }
        if (ftp != null && ftp <= 0) throw new IllegalArgumentException("FTP must be a positive integer.");
        if (weightKg != null && (weightKg <= 0 || weightKg > 300)) throw new IllegalArgumentException("weightKg must be 1-300.");
        if (thresholdPaceSecPerKm != null && thresholdPaceSecPerKm <= 0) throw new IllegalArgumentException("thresholdPaceSecPerKm must be positive.");
        if (swimCssSecPer100m != null && swimCssSecPer100m <= 0) throw new IllegalArgumentException("swimCssSecPer100m must be positive.");

        String userId = SecurityUtils.getCurrentUserId();
        User u = userService.getUserById(userId);
        UserService.HeartRateReferences heartRate = new UserService.HeartRateReferences(
                maxHr != null ? maxHr : u.getMaxHr(),
                lthr != null ? lthr : u.getLthr(),
                restingHr != null ? restingHr : u.getRestingHr());
        return UserProfile.from(userService.updateSettings(userId,
                ftp != null ? ftp : u.getFtp(),
                weightKg != null ? weightKg : u.getWeightKg(),
                thresholdPaceSecPerKm != null ? thresholdPaceSecPerKm : u.getFunctionalThresholdPace(),
                swimCssSecPer100m != null ? swimCssSecPer100m : u.getCriticalSwimSpeed(),
                u.getPace5k(), u.getPace10k(), u.getPaceHalfMarathon(), u.getPaceMarathon(),
                u.getVo2maxPower(), u.getVo2maxPace(),
                u.getPower3MinW(), u.getPower12MinW(),
                heartRate,
                u.getCustomZoneReferenceValues(), u.getAiPrePrompt(), u.getAiPrePromptEnabled()));
    }

    @Tool(description = "Get the dated history of reference values, oldest first: each entry has the type "
            + "(FTP watts, THRESHOLD_PACE sec/km, CSS sec/100m, LTHR / MAX_HR / RESTING_HR bpm, WEIGHT_KG), the "
            + "value, the date it became effective and its source (ATHLETE, ONBOARDING, TEST or BASELINE). "
            + "Session TSS/IF is computed against the value valid on the session date. Omit athleteId for your "
            + "own history; pass a coached athlete's id to read theirs (requires COACH role and a coaching "
            + "relationship).")
    public List<ThresholdHistoryEntrySummary> getThresholdHistory(
            @ToolParam(required = false, description = "Coached athlete's user ID. Omit/null for your own history.") String athleteId) {
        String subjectId = accessResolver.resolve(athleteId).subjectId();
        return thresholdHistoryService.getHistory(subjectId).stream()
                .map(ThresholdHistoryEntrySummary::from)
                .toList();
    }

    public record ThresholdHistoryEntrySummary(String type, Integer value, String effectiveFrom, String source) {
        static ThresholdHistoryEntrySummary from(ThresholdHistoryService.ThresholdHistoryItem i) {
            return new ThresholdHistoryEntrySummary(
                    i.type() != null ? i.type().name() : null,
                    i.value(),
                    i.effectiveFrom() != null ? i.effectiveFrom().toString() : null,
                    i.source() != null ? i.source().name() : null);
        }
    }

    public record UserProfile(String id, String alias, String role,
                               Integer ftp, Integer weightKg,
                               Integer functionalThresholdPace, Integer criticalSwimSpeed,
                               Integer pace5k, Integer pace10k,
                               Integer maxHr, Integer lthr, Integer restingHr,
                               Double ctl, Double atl, Double tsb) {
        public static UserProfile from(User u) {
            return new UserProfile(
                    u.getId(), u.getAlias(),
                    u.getRole() != null ? u.getRole().name() : null,
                    u.getFtp(), u.getWeightKg(),
                    u.getFunctionalThresholdPace(), u.getCriticalSwimSpeed(),
                    u.getPace5k(), u.getPace10k(),
                    u.getMaxHr(), u.getLthr(), u.getRestingHr(),
                    u.getCtl(), u.getAtl(), u.getTsb());
        }
    }
}
