package com.koval.trainingplannerbackend.training.metrics;

import com.koval.trainingplannerbackend.training.history.CompletedSession;

import java.time.LocalDate;

/**
 * Best average power for one duration, with the session it was set in.
 *
 * @param durationSeconds the effort duration, one of {@link PowerCurveService#CURVE_DURATIONS}
 * @param watts           the best average power over that duration
 * @param sessionId       the completed session holding the effort
 * @param sessionTitle    that session's title, may be null
 * @param date            the day the session was completed, may be null for legacy sessions
 */
public record PowerRecord(int durationSeconds, double watts, String sessionId, String sessionTitle,
                          LocalDate date) {

    public static PowerRecord of(int durationSeconds, double watts, CompletedSession session) {
        LocalDate date = session.getCompletedAt() == null ? null : session.getCompletedAt().toLocalDate();
        return new PowerRecord(durationSeconds, watts, session.getId(), session.getTitle(), date);
    }
}
