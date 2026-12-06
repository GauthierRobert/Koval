package com.koval.trainingplannerbackend.training.analytics.dto;

import java.time.LocalDate;

/**
 * Critical power estimated at the end of a month from the best efforts of the preceding window.
 *
 * @param month       {@code YYYY-MM}
 * @param windowStart first day of the efforts window
 * @param windowEnd   last day of the window (the month's end, or the range's end)
 * @param cp          critical power (W), null when the window lacks 5–20 min efforts
 * @param wPrimeKj    W′ in kJ
 * @param best5min    best 5-minute power of the window (W)
 * @param best10min   best 10-minute power (W)
 * @param best20min   best 20-minute power (W)
 * @param ftp         the FTP saved on {@code windowEnd} (W), for comparison
 * @param rides       rides with a power curve in the window
 */
public record CriticalPowerPoint(String month, LocalDate windowStart, LocalDate windowEnd, Integer cp,
                                 Double wPrimeKj, Double best5min, Double best10min, Double best20min,
                                 Integer ftp, int rides) {}
