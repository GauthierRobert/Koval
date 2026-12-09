package com.koval.trainingplannerbackend.integration.library;

import java.time.LocalDateTime;

/**
 * One connected app a workout can be sent to without planning it.
 *
 * @param providerId {@code garmin}, {@code wahoo} or {@code suunto}
 * @param supported  false when the app cannot take this workout (e.g. a swim on Wahoo)
 * @param sentAt     when it was last sent to that app, null when never
 */
public record WorkoutLibraryTargetResponse(String providerId, boolean supported, LocalDateTime sentAt) {}
