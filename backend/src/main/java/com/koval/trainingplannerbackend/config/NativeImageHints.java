package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.ai.tools.action.CreationTrainingToolService;
import com.koval.trainingplannerbackend.ai.tools.action.CreationTrainingWithClubSessionToolService;
import com.koval.trainingplannerbackend.ai.tools.club.ClubToolService;
import com.koval.trainingplannerbackend.ai.tools.coach.CoachToolService;
import com.koval.trainingplannerbackend.ai.tools.goal.GoalToolService;
import com.koval.trainingplannerbackend.ai.tools.history.HistoryToolService;
import com.koval.trainingplannerbackend.ai.tools.plan.PlanToolService;
import com.koval.trainingplannerbackend.ai.tools.race.RaceToolService;
import com.koval.trainingplannerbackend.ai.tools.scheduling.SchedulingToolService;
import com.koval.trainingplannerbackend.ai.tools.training.TrainingToolService;
import com.koval.trainingplannerbackend.ai.tools.zone.ZoneToolService;
import com.koval.trainingplannerbackend.chat.ChatBroadcastMessage;
import com.koval.trainingplannerbackend.club.feed.ClubFeedBroadcastMessage;
import com.koval.trainingplannerbackend.training.history.AnalyticsService;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.metrics.PowerCurveService;
import com.koval.trainingplannerbackend.plan.notation.PlanImportResponse;
import com.koval.trainingplannerbackend.plan.notation.PlanPreviewResponse;
import com.koval.trainingplannerbackend.training.notation.NotationLineError;
import com.koval.trainingplannerbackend.training.notation.dto.BatchImportResponse;
import com.koval.trainingplannerbackend.training.notation.dto.BatchPreviewResponse;
import com.koval.trainingplannerbackend.training.notation.dto.ImportedTraining;
import com.koval.trainingplannerbackend.training.notation.dto.WorkoutPreview;
import com.koval.trainingplannerbackend.training.running.RunProfile;
import com.koval.trainingplannerbackend.training.running.dto.AerobicRun;
import com.koval.trainingplannerbackend.training.running.dto.AerobicTrend;
import com.koval.trainingplannerbackend.training.running.dto.AerobicTrendResponse;
import com.koval.trainingplannerbackend.training.running.dto.AerobicWeek;
import com.koval.trainingplannerbackend.training.running.dto.CriticalSpeed;
import com.koval.trainingplannerbackend.training.running.dto.PaceProfileResponse;
import com.koval.trainingplannerbackend.training.running.dto.PaceRecord;
import com.koval.trainingplannerbackend.training.running.dto.RacePrediction;
import com.koval.trainingplannerbackend.training.running.dto.ThresholdPaceResponse;
import com.koval.trainingplannerbackend.mcp.McpClubTools;
import com.koval.trainingplannerbackend.mcp.McpCoachTools;
import com.koval.trainingplannerbackend.mcp.McpContextTools;
import com.koval.trainingplannerbackend.mcp.McpEffectivenessTools;
import com.koval.trainingplannerbackend.mcp.McpGoalTools;
import com.koval.trainingplannerbackend.mcp.McpHistoryTools;
import com.koval.trainingplannerbackend.mcp.McpIntegrationTools;
import com.koval.trainingplannerbackend.mcp.McpNotationTools;
import com.koval.trainingplannerbackend.mcp.McpPlanTools;
import com.koval.trainingplannerbackend.mcp.McpProfileTools;
import com.koval.trainingplannerbackend.mcp.McpRaceTools;
import com.koval.trainingplannerbackend.mcp.McpRunningTools;
import com.koval.trainingplannerbackend.mcp.McpSchedulingTools;
import com.koval.trainingplannerbackend.mcp.McpTrainingTools;
import com.koval.trainingplannerbackend.mcp.McpZoneTools;
import com.koval.trainingplannerbackend.mcp.McpWellnessTools;
import com.koval.trainingplannerbackend.mcp.McpPacingTools;
import org.springframework.aot.hint.MemberCategory;
import org.springframework.aot.hint.RuntimeHints;
import org.springframework.aot.hint.RuntimeHintsRegistrar;
import org.springframework.aot.hint.TypeReference;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.ImportRuntimeHints;

@Configuration
@ImportRuntimeHints(NativeImageHints.Registrar.class)
public class NativeImageHints {

    static class Registrar implements RuntimeHintsRegistrar {

        @Override
        public void registerHints(RuntimeHints hints, ClassLoader classLoader) {
            registerToolServiceHints(hints);
            registerSerializationHints(hints);
            registerResourceHints(hints);
        }

        private void registerSerializationHints(RuntimeHints hints) {
            // Records serialized via Jackson (e.g. Pub/Sub broker payloads, MCP tool results)
            // need reflection. Inner records of @Tool classes are covered by the tool-service
            // loop; these are external records returned from MCP tools.
            Class<?>[] recordTypes = {
                    ClubFeedBroadcastMessage.class,
                    ChatBroadcastMessage.class,
                    AnalyticsService.PmcDataPoint.class,
                    CompletedSession.BlockSummary.class,
                    PowerCurveService.VolumeEntry.class,
                    // Running analytics: REST/MCP responses and the profile stored on sessions.
                    RunProfile.class,
                    PaceProfileResponse.class,
                    PaceRecord.class,
                    CriticalSpeed.class,
                    RacePrediction.class,
                    AerobicTrendResponse.class,
                    AerobicRun.class,
                    AerobicWeek.class,
                    AerobicTrend.class,
                    ThresholdPaceResponse.class,
                    // Notation import: REST/MCP responses.
                    BatchPreviewResponse.class,
                    BatchImportResponse.class,
                    WorkoutPreview.class,
                    ImportedTraining.class,
                    NotationLineError.class,
                    PlanPreviewResponse.class,
                    PlanPreviewResponse.WeekPreview.class,
                    PlanPreviewResponse.DayPreview.class,
                    PlanImportResponse.class,
                    // Race catalog map pins and the bundled catalog entries (read with Jackson).
                    com.koval.trainingplannerbackend.race.RaceMapPin.class,
                    com.koval.trainingplannerbackend.race.RaceCatalogEntry.class
            };
            for (Class<?> type : recordTypes) {
                hints.reflection().registerType(type,
                        MemberCategory.ACCESS_DECLARED_FIELDS,
                        MemberCategory.INVOKE_DECLARED_CONSTRUCTORS,
                        MemberCategory.INVOKE_DECLARED_METHODS);
            }

            // Package-private records used as MongoTemplate aggregation projection targets.
            // Spring Data Mongo invokes the canonical constructor and accessors via reflection.
            // Open-Meteo geocoding responses (package-private, read by Jackson through RestTemplate).
            for (String type : new String[] {
                    "com.koval.trainingplannerbackend.race.RaceGeocoder$SearchResponse",
                    "com.koval.trainingplannerbackend.race.RaceGeocoder$Result"}) {
                hints.reflection().registerType(TypeReference.of(type),
                        MemberCategory.ACCESS_DECLARED_FIELDS,
                        MemberCategory.INVOKE_DECLARED_CONSTRUCTORS);
            }

            String[] packagePrivateRecordTypes = {
                    "com.koval.trainingplannerbackend.chat.ChatMessageCustomRepository$UnreadCountResult"
            };
            for (String type : packagePrivateRecordTypes) {
                hints.reflection().registerType(TypeReference.of(type),
                        MemberCategory.ACCESS_DECLARED_FIELDS,
                        MemberCategory.INVOKE_DECLARED_CONSTRUCTORS,
                        MemberCategory.INVOKE_DECLARED_METHODS);
            }
        }

        private void registerToolServiceHints(RuntimeHints hints) {
            // All @Tool service classes need full reflection for Spring AI tool discovery
            Class<?>[] toolServices = {
                    SchedulingToolService.class,
                    TrainingToolService.class,
                    ZoneToolService.class,
                    HistoryToolService.class,
                    ClubToolService.class,
                    CreationTrainingWithClubSessionToolService.class,
                    CreationTrainingToolService.class,
                    RaceToolService.class,
                    GoalToolService.class,
                    CoachToolService.class,
                    PlanToolService.class,
                    McpTrainingTools.class,
                    McpSchedulingTools.class,
                    McpHistoryTools.class,
                    McpCoachTools.class,
                    McpZoneTools.class,
                    McpPlanTools.class,
                    McpGoalTools.class,
                    McpClubTools.class,
                    McpRaceTools.class,
                    McpProfileTools.class,
                    McpContextTools.class,
                    McpEffectivenessTools.class,
                    McpRunningTools.class,
                    McpNotationTools.class,
                    McpIntegrationTools.class,
                    McpWellnessTools.class,
                    McpPacingTools.class
            };

            for (Class<?> toolService : toolServices) {
                hints.reflection().registerType(toolService,
                        MemberCategory.ACCESS_DECLARED_FIELDS,
                        MemberCategory.INVOKE_DECLARED_CONSTRUCTORS,
                        MemberCategory.INVOKE_DECLARED_METHODS,
                        MemberCategory.INVOKE_PUBLIC_METHODS);

                // Register inner classes (records defined inside tool services)
                for (Class<?> inner : toolService.getDeclaredClasses()) {
                    hints.reflection().registerType(inner,
                            MemberCategory.ACCESS_DECLARED_FIELDS,
                            MemberCategory.INVOKE_DECLARED_CONSTRUCTORS,
                            MemberCategory.INVOKE_DECLARED_METHODS);
                }
            }
        }

        private void registerResourceHints(RuntimeHints hints) {
            // Prompt files loaded via ClassPathResource in AIConfig
            String[] prompts = {
                    "prompts/action-training-session.md",
                    "prompts/action-zone.md",
                    "prompts/analysis.md",
                    "prompts/club-management.md",
                    "prompts/coach-management.md",
                    "prompts/common-rules.md",
                    "prompts/general.md",
                    "prompts/planner.md",
                    "prompts/race-completion.md",
                    "prompts/router.md",
                    "prompts/scheduling.md",
                    "prompts/training-creation.md"
            };

            for (String prompt : prompts) {
                hints.resources().registerPattern(prompt);
            }
            // Curated race catalog imported by RaceCatalogImport.
            hints.resources().registerPattern("races/catalog.json");

            // Koval skill folders served by SkillController. Each skill has a SKILL.md
            // at the root and optional resources/ assets — register all of them.
            String[] skillResources = {
                    "skills/koval-athlete/SKILL.md",
                    "skills/koval-athlete/resources/athlete-profile.template.md",
                    "skills/koval-athlete/resources/onboarding.md",
                    "skills/koval-athlete/resources/zone-setup.md",
                    "skills/koval-athlete/resources/analyze-last-ride.md",
                    "skills/koval-athlete/resources/form-check.md",
                    "skills/koval-athlete/resources/power-curve-report.md",
                    "skills/koval-athlete/resources/find-workout.md",
                    "skills/koval-athlete/resources/create-workout.md",
                    "skills/koval-athlete/resources/plan-my-week.md",
                    "skills/koval-athlete/resources/prep-race.md",
                    "skills/koval-athlete/resources/training-methods.md",
                    "skills/koval-coach/SKILL.md",
                    "skills/koval-coach/resources/coach-profile.template.md",
                    "skills/koval-coach/resources/onboarding.md",
                    "skills/koval-coach/resources/weekly-review.md",
                    "skills/koval-coach/resources/athlete-deepdive.md",
                    "skills/koval-coach/resources/create-workout.md",
                    "skills/koval-coach/resources/assign-workout.md",
                    "skills/koval-coach/resources/build-plan.md",
                    "skills/koval-coach/resources/club-sessions.md",
                    "skills/koval-coach/resources/publish-club-gazette.md",
                    "skills/koval-coach/resources/training-methods.md",
                    "skills/koval-workout-text/SKILL.md",
                    "skills/koval-workout-text/resources/koval-workouts-prompt.md",
                    "skills/koval-plan-text/SKILL.md",
                    "skills/koval-plan-text/resources/koval-plan-prompt.md",
                    // Shared assets merged into every skill bundle (see SkillService.KNOWN_SHARED_ASSETS)
                    "skills/_shared/resources/training-methods/block-periodization.md",
                    "skills/_shared/resources/training-methods/daniels.md",
                    "skills/_shared/resources/training-methods/lydiard.md",
                    "skills/_shared/resources/training-methods/maffetone.md",
                    "skills/_shared/resources/training-methods/norwegian.md",
                    "skills/_shared/resources/training-methods/polarized.md",
                    "skills/_shared/resources/training-methods/pyramidal.md",
                    "skills/_shared/resources/training-methods/sweet-spot.md"
            };
            for (String skill : skillResources) {
                hints.resources().registerPattern(skill);
            }
        }
    }
}
