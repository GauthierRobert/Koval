package com.koval.trainingplannerbackend.training.running.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * Running pace profile of a period: its best efforts against the all-time ones, the critical
 * speed fitted on them and the race times they imply.
 *
 * @param runCount                           runs completed in the period
 * @param period                             best effort per duration in the period
 * @param allTime                            best effort per duration ever recorded
 * @param criticalSpeed                      fitted on the period's 3–20 min efforts; null when they do not fit
 * @param predictions                        race times from the period's efforts of 5 min or more
 * @param thresholdPaceSecondsPerKm          threshold pace saved on the profile, null if none
 * @param suggestedThresholdPaceSecondsPerKm critical-speed pace when it is at least 2 % faster
 *                                           than the saved one (or none is saved); else null
 */
public record PaceProfileResponse(LocalDate from, LocalDate to, int runCount,
                                  List<PaceRecord> period, List<PaceRecord> allTime,
                                  CriticalSpeed criticalSpeed, List<RacePrediction> predictions,
                                  Integer thresholdPaceSecondsPerKm,
                                  Integer suggestedThresholdPaceSecondsPerKm) {
}
