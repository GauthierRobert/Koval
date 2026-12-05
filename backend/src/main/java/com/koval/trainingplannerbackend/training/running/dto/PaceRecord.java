package com.koval.trainingplannerbackend.training.running.dto;

import com.koval.trainingplannerbackend.training.history.CompletedSession;

import java.time.LocalDate;

/**
 * Best average pace for one duration, with the run it was set in.
 *
 * @param durationSeconds   the effort duration
 * @param speedMps          best average speed over that duration (m/s)
 * @param paceSecondsPerKm  the same as a pace
 * @param distanceMeters    distance covered in the effort
 * @param sessionId         the run holding the effort
 * @param sessionTitle      that run's title, may be null
 * @param date              the day of the run
 */
public record PaceRecord(int durationSeconds, double speedMps, int paceSecondsPerKm, double distanceMeters,
                         String sessionId, String sessionTitle, LocalDate date) {

    public static PaceRecord of(int durationSeconds, double speedMps, CompletedSession session) {
        return new PaceRecord(durationSeconds, speedMps, paceOf(speedMps),
                Math.round(speedMps * durationSeconds * 10) / 10.0,
                session.getId(), session.getTitle(), session.getCompletedAt().toLocalDate());
    }

    /** Seconds per kilometer for a speed in m/s. */
    public static int paceOf(double speedMps) {
        return speedMps > 0 ? (int) Math.round(1000 / speedMps) : 0;
    }
}
