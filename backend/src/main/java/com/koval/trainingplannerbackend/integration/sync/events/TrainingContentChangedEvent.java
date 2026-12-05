package com.koval.trainingplannerbackend.integration.sync.events;

/**
 * A training's content (title, blocks, sport...) was edited. Copies of it already pushed to an
 * athlete's external calendar for an upcoming date are refreshed by {@code WorkoutSyncDispatcher}.
 * Published by {@code TrainingService}, which does not know which providers exist.
 */
public record TrainingContentChangedEvent(String trainingId) {}
