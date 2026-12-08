package com.koval.trainingplannerbackend.plan.ai;

import com.koval.trainingplannerbackend.plan.notation.PlanPreviewResponse;

/**
 * A generated plan, not created yet: its plan notation (to review and create through the plan-from-text
 * dialog), the coach's explanation, the preview of the text with its line errors, and the goal to link
 * the plan to when it is created (null when none was chosen).
 */
public record PlanGenerationResponse(String text, String explanation, PlanPreviewResponse preview,
                                     String goalId) {
}
