package com.koval.trainingplannerbackend.training.analytics.dto;

import java.time.LocalDateTime;
import java.util.Map;

/**
 * One session as the explorer sees it.
 *
 * @param sessionId   the completed session
 * @param completedAt when it was completed
 * @param sport       CYCLING, RUNNING, SWIMMING or BRICK (legacy sessions without a sport: CYCLING)
 * @param title       session title
 * @param race        the athlete classified it as a race effort
 * @param metrics     metric key → value, only the metrics this session has (see ExplorerMetric)
 */
public record ExplorerSession(String sessionId, LocalDateTime completedAt, String sport, String title,
                              boolean race, Map<String, Double> metrics) {}
