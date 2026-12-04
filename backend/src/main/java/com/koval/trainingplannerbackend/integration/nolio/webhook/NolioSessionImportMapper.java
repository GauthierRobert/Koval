package com.koval.trainingplannerbackend.integration.nolio.webhook;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.integration.nolio.NolioObjects;
import com.koval.trainingplannerbackend.integration.nolio.NolioSportCatalog;
import com.koval.trainingplannerbackend.training.history.CompletedSession;
import com.koval.trainingplannerbackend.training.model.SportType;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.List;

/**
 * Maps a Nolio API v2 realized training ({@code GET real/trainings/{id}/}, also the
 * {@code data.object} of {@code real.training.*} webhooks) to a {@link CompletedSession}.
 * v2 quantities are {@code {value, unit}} objects, missing values are {@code null}, and
 * rows from restricted connectors (Strava, Whoop) carry {@code null} measured fields.
 * Power and heart-rate averages are read when present under their usual names.
 */
@Component
public class NolioSessionImportMapper {

    private final NolioSportCatalog sportCatalog;

    public NolioSessionImportMapper(NolioSportCatalog sportCatalog) {
        this.sportCatalog = sportCatalog;
    }

    public CompletedSession map(User user, JsonNode workout) {
        CompletedSession session = new CompletedSession();
        session.setNolioActivityId(workout.path("id").asText(null));
        String name = NolioObjects.text(workout, "name");
        session.setTitle(name != null ? name : "Nolio activity");
        SportType sport = sportCatalog.toSportType(user, NolioObjects.sportId(workout));
        session.setSportType(sport != null ? sport.name() : "OTHER");
        session.setCompletedAt(completedAt(workout));
        session.setSyntheticCompletion(false);

        Double durationSeconds = NolioObjects.seconds(workout.path("duration"));
        int duration = durationSeconds != null ? (int) Math.round(durationSeconds) : 0;
        session.setTotalDurationSeconds(duration);

        Double meters = NolioObjects.meters(workout.path("distance"));
        if (meters != null && meters > 0) {
            session.setTotalDistance(meters);
            if (duration > 0) {
                session.setAvgSpeed(meters / duration);
            }
        }

        Double avgPower = firstValue(workout, "avg_power", "avg_watts", "avg_watt");
        if (avgPower != null && avgPower > 0) {
            session.setAvgPower(avgPower);
        }
        Double np = firstValue(workout, "normalized_power", "np");
        if (np != null && np > 0) {
            session.setNormalizedPower(np);
        }
        Double avgHr = firstValue(workout, "avg_hr", "avg_heartrate", "avg_heart_rate");
        if (avgHr != null && avgHr > 0) {
            session.setAvgHR(avgHr);
        }
        Double rpe = NolioObjects.value(workout.path("debrief").path("rpe"));
        if (rpe != null && rpe > 0) {
            session.setRpe((int) Math.round(rpe));
        }
        Double tss = NolioObjects.value(workout.path("load").path("coggan"));
        if (tss == null) tss = NolioObjects.value(workout.path("coggan_load"));
        if (tss != null && tss > 0) {
            session.setTss(tss);
        }

        if (session.getTotalDistance() != null || duration > 0) {
            session.setBlockSummaries(List.of(new CompletedSession.BlockSummary(
                    session.getTitle(),
                    session.getSportType(),
                    duration,
                    0, session.getAvgPower(),
                    session.getAvgCadence(), session.getAvgHR(),
                    session.getTotalDistance() != null ? session.getTotalDistance() : 0)));
        }
        return session;
    }

    private static Double firstValue(JsonNode workout, String... fields) {
        for (String field : fields) {
            Double value = NolioObjects.value(workout.path(field));
            if (value != null) return value;
        }
        return null;
    }

    /** Refreshes a previously imported session in place after an updated_event. */
    public void applyUpdate(CompletedSession target, CompletedSession fromNolio) {
        target.setTitle(fromNolio.getTitle());
        target.setSportType(fromNolio.getSportType());
        if (fromNolio.getCompletedAt() != null) {
            target.setCompletedAt(fromNolio.getCompletedAt());
        }
        target.setTotalDurationSeconds(fromNolio.getTotalDurationSeconds());
        if (fromNolio.getTotalDistance() != null) {
            target.setTotalDistance(fromNolio.getTotalDistance());
        }
        if (fromNolio.getAvgPower() > 0) {
            target.setAvgPower(fromNolio.getAvgPower());
        }
        if (fromNolio.getAvgHR() > 0) {
            target.setAvgHR(fromNolio.getAvgHR());
        }
        if (fromNolio.getNormalizedPower() != null) {
            target.setNormalizedPower(fromNolio.getNormalizedPower());
        }
        if (fromNolio.getRpe() != null) {
            target.setRpe(fromNolio.getRpe());
        }
        if (fromNolio.getTss() != null) {
            target.setTss(fromNolio.getTss());
        }
    }

    private static LocalDateTime completedAt(JsonNode workout) {
        String dateStart = workout.path("date_start").asText(null);
        if (dateStart == null || dateStart.isBlank()) return null;
        try {
            LocalDate date = LocalDate.parse(dateStart);
            String hourStart = NolioObjects.text(workout, "hour_start");
            if (hourStart != null) {
                return date.atTime(LocalTime.parse(hourStart));
            }
            return date.atStartOfDay();
        } catch (DateTimeParseException e) {
            return null;
        }
    }
}
