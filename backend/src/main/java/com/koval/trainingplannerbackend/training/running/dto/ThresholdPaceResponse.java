package com.koval.trainingplannerbackend.training.running.dto;

/** Threshold pace saved from the critical speed, with the value it replaced (null if none). */
public record ThresholdPaceResponse(int thresholdPaceSecondsPerKm, Integer previousSecondsPerKm) {
}
