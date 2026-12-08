package com.koval.trainingplannerbackend.plan.ai;

/** Asks a language model for a plan: one call, the answer's text. */
public interface PlanTextGenerator {

    /** The model's whole text answer to {@code userMessage} under {@code systemPrompt}. */
    String generate(String systemPrompt, String userMessage);
}
