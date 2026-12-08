package com.koval.trainingplannerbackend.integration.activity;

import com.koval.trainingplannerbackend.training.history.CompletedSession;

import java.util.Arrays;
import java.util.function.BiConsumer;
import java.util.function.Function;

/**
 * The connected apps activities are imported from, each with the {@link CompletedSession} field
 * holding its activity id (unique across all sessions).
 */
public enum ActivityProvider {
    STRAVA(CompletedSession::getStravaActivityId, CompletedSession::setStravaActivityId),
    GARMIN(CompletedSession::getGarminActivityId, CompletedSession::setGarminActivityId),
    ZWIFT(CompletedSession::getZwiftActivityId, CompletedSession::setZwiftActivityId),
    NOLIO(CompletedSession::getNolioActivityId, CompletedSession::setNolioActivityId),
    POLAR(CompletedSession::getPolarActivityId, CompletedSession::setPolarActivityId),
    SUUNTO(CompletedSession::getSuuntoActivityId, CompletedSession::setSuuntoActivityId),
    COROS(CompletedSession::getCorosActivityId, CompletedSession::setCorosActivityId),
    WAHOO(CompletedSession::getWahooActivityId, CompletedSession::setWahooActivityId);

    private final Function<CompletedSession, String> getter;
    private final BiConsumer<CompletedSession, String> setter;

    ActivityProvider(Function<CompletedSession, String> getter, BiConsumer<CompletedSession, String> setter) {
        this.getter = getter;
        this.setter = setter;
    }

    /** This provider's activity id on {@code session}, or null. */
    public String idOf(CompletedSession session) {
        return getter.apply(session);
    }

    public void setId(CompletedSession session, String activityId) {
        setter.accept(session, activityId);
    }

    /** True when the session came from (or was matched with) at least one connected app. */
    public static boolean hasAnyProviderId(CompletedSession session) {
        return Arrays.stream(values()).anyMatch(p -> p.idOf(session) != null);
    }

    /** True when a provider other than {@code provider} is attached to the session. */
    public static boolean hasOtherProviderId(CompletedSession session, ActivityProvider provider) {
        return Arrays.stream(values()).anyMatch(p -> p != provider && p.idOf(session) != null);
    }
}
