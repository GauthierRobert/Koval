package com.koval.trainingplannerbackend.auth.threshold;

import java.util.Set;

/** Queries of {@link ThresholdHistoryRepository} that Spring Data cannot derive. */
public interface ThresholdHistoryRepositoryCustom {

    /** The threshold types the user has at least one history entry for (a distinct query). */
    Set<ThresholdType> findRecordedTypes(String userId);
}
