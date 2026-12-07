package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.pacing.dto.AthleteProfile;
import com.koval.trainingplannerbackend.pacing.dto.PacingContext;
import com.koval.trainingplannerbackend.pacing.dto.RouteCoordinate;
import com.koval.trainingplannerbackend.race.Race;
import com.koval.trainingplannerbackend.race.RaceService;
import com.koval.trainingplannerbackend.race.briefing.RaceBriefingResponse.HourlyForecast;
import com.koval.trainingplannerbackend.race.briefing.RaceBriefingResponse.WeatherForecast;
import com.koval.trainingplannerbackend.race.briefing.WeatherForecastClient;
import com.koval.trainingplannerbackend.training.metrics.PowerCurveService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Defaults the pacing form starts from: thresholds from the user profile, fatigue resistance derived from
 * the athlete's Fatigue Resistance Index (FRI, 60-min / 5-min best power), and race-day wind from the
 * Open-Meteo forecast at the race start. Every default can be overridden in the request profile.
 */
@Service
public class PacingDefaultsService {

    private static final Logger log = LoggerFactory.getLogger(PacingDefaultsService.class);

    /** Power curve window used for the FRI: recent enough to reflect current durability. */
    static final int FRI_WINDOW_DAYS = 90;
    /** FRI → factor mapping: 0.60 maps to 0, 0.90 to 1, so a "good" FRI of 0.75 is neutral (0.5). */
    private static final double FRI_LOW = 0.60;
    private static final double FRI_HIGH = 0.90;
    private static final double MIN_FACTOR = 0.05;
    private static final double MAX_FACTOR = 0.95;
    /** Race window (local hours) the forecast wind is averaged over. */
    private static final int RACE_HOUR_FROM = 6;
    private static final int RACE_HOUR_TO = 18;

    private final UserService userService;
    private final PowerCurveService powerCurveService;
    private final RaceService raceService;
    private final WeatherForecastClient weatherClient;

    public PacingDefaultsService(UserService userService, PowerCurveService powerCurveService,
                                 RaceService raceService, WeatherForecastClient weatherClient) {
        this.userService = userService;
        this.powerCurveService = powerCurveService;
        this.raceService = raceService;
        this.weatherClient = weatherClient;
    }

    /** Default athlete profile from the user's settings, with fatigue resistance from their FRI. */
    public AthleteProfile defaultProfile(String userId) {
        User user = userService.getUserById(userId);
        return new AthleteProfile(
                user.getFtp(), user.getWeightKg(),
                user.getFunctionalThresholdPace(), user.getCriticalSwimSpeed(),
                defaultFatigueResistance(userId), "MIXED", null, null, null, null, "ROAD_AERO");
    }

    /** Fatigue resistance (0–1) derived from the recent FRI, or the neutral 0.5 when it cannot be computed. */
    public double defaultFatigueResistance(String userId) {
        return currentFri(userId)
                .map(fri -> fatigueResistanceFromFri(fri.fri()))
                .orElse(AthleteProfile.NEUTRAL_FATIGUE_RESISTANCE);
    }

    /**
     * Where the defaults come from: the FRI behind the fatigue-resistance default and, when {@code raceId}
     * names a dated race with a GPX course, the forecast race-day wind.
     */
    public PacingContext context(String userId, String raceId) {
        Optional<PowerCurveService.FriResult> fri = currentFri(userId);
        double factor = fri.map(f -> fatigueResistanceFromFri(f.fri()))
                .orElse(AthleteProfile.NEUTRAL_FATIGUE_RESISTANCE);
        Wind wind = raceId == null || raceId.isBlank() ? Wind.NONE : raceDayWind(raceId);
        return new PacingContext(
                factor,
                fri.isPresent() ? "FRI" : "DEFAULT",
                fri.map(PowerCurveService.FriResult::fri).orElse(null),
                fri.map(PowerCurveService.FriResult::level).orElse(null),
                wind.speedKmh(), wind.directionDeg(), wind.source(), wind.date());
    }

    /**
     * Profile carrying only the race-day forecast wind (speed and direction) of {@code raceId}, for callers
     * that generate a plan without a form (MCP). Every other field is null so the user's settings fill them;
     * the wind fields are null too when no forecast is available.
     */
    public AthleteProfile raceDayWindProfile(String raceId) {
        Wind wind = raceDayWind(raceId);
        return new AthleteProfile(null, null, null, null, null, null, null, null, null, null, null,
                wind.speedKmh(), wind.directionDeg());
    }

    /** Linear map of an FRI to the 0–1 fatigue-resistance factor, clamped to [0.05, 0.95]. */
    static double fatigueResistanceFromFri(double fri) {
        double factor = (fri - FRI_LOW) / (FRI_HIGH - FRI_LOW);
        return Math.round(Math.max(MIN_FACTOR, Math.min(MAX_FACTOR, factor)) * 100.0) / 100.0;
    }

    /** Mean forecast wind speed over the race window, or {@code null} when no hour carries a value. */
    static Double averageRaceWindowWind(List<HourlyForecast> hourly) {
        if (hourly == null) return null;
        double avg = hourly.stream()
                .filter(h -> h.windSpeedKmh() != null && inRaceWindow(h.time()))
                .mapToDouble(HourlyForecast::windSpeedKmh)
                .average().orElse(Double.NaN);
        return Double.isNaN(avg) ? null : Math.round(avg * 10.0) / 10.0;
    }

    /**
     * Mean forecast wind direction (degrees the wind blows FROM) over the race window: a circular mean of the
     * hourly directions weighted by the hourly speed, so 350° and 10° average to 0°, not 180°, and calm hours
     * barely count. {@code null} when no hour carries both values or the directions cancel out.
     */
    static Double averageRaceWindowWindDirection(List<HourlyForecast> hourly) {
        if (hourly == null) return null;
        List<HourlyForecast> usable = hourly.stream()
                .filter(h -> h.windSpeedKmh() != null && h.windDirectionDeg() != null && inRaceWindow(h.time()))
                .toList();
        Double mean = WindModel.circularMeanDeg(
                usable.stream().mapToDouble(HourlyForecast::windDirectionDeg).toArray(),
                usable.stream().mapToDouble(HourlyForecast::windSpeedKmh).toArray());
        return mean == null ? null : (double) (Math.round(mean) % 360);
    }

    private static boolean inRaceWindow(String time) {
        // Open-Meteo local time: "2026-06-14T07:00"
        if (time == null || time.length() < 13) return false;
        try {
            int hour = Integer.parseInt(time.substring(11, 13));
            return hour >= RACE_HOUR_FROM && hour <= RACE_HOUR_TO;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private Optional<PowerCurveService.FriResult> currentFri(String userId) {
        try {
            LocalDate today = LocalDate.now();
            Map<Integer, Double> curve = powerCurveService.getBestPowerCurve(
                    userId, today.minusDays(FRI_WINDOW_DAYS), today);
            return Optional.ofNullable(PowerCurveService.computeFri(curve));
        } catch (RuntimeException e) {
            log.warn("Could not compute FRI for pacing defaults of user {}: {}", userId, e.getMessage());
            return Optional.empty();
        }
    }

    private record Wind(Double speedKmh, Double directionDeg, String source, String date) {
        static final Wind NONE = new Wind(null, null, "NONE", null);
    }

    private Wind raceDayWind(String raceId) {
        Race race = raceService.getRaceById(raceId);
        String date = race.getScheduledDate();
        if (date == null || date.isBlank()) return Wind.NONE;
        RouteCoordinate start = raceStart(race);
        if (start == null) return new Wind(null, null, "UNAVAILABLE", date);
        return weatherClient.fetchRaceDayForecast(start.lat(), start.lon(), date)
                .map(WeatherForecast::hourly)
                .filter(hourly -> averageRaceWindowWind(hourly) != null)
                .map(hourly -> new Wind(averageRaceWindowWind(hourly), averageRaceWindowWindDirection(hourly),
                        "FORECAST", date))
                .orElse(new Wind(null, null, "UNAVAILABLE", date));
    }

    private RouteCoordinate raceStart(Race race) {
        for (String discipline : List.of("bike", "run", "swim")) {
            if (!hasGpx(race, discipline)) continue;
            try {
                List<RouteCoordinate> coords = raceService.getRouteCoordinates(race.getId(), discipline);
                RouteCoordinate first = coords.stream().filter(Objects::nonNull).findFirst().orElse(null);
                if (first != null) return first;
            } catch (RuntimeException e) {
                log.debug("No usable {} course for race {}: {}", discipline, race.getId(), e.getMessage());
            }
        }
        return null;
    }

    /** From the presence flags: the cached race carries no GPX bytes (empty uploads are rejected). */
    private static boolean hasGpx(Race race, String discipline) {
        return switch (discipline) {
            case "bike" -> race.bikeGpxPresent();
            case "run" -> race.runGpxPresent();
            default -> race.swimGpxPresent();
        };
    }
}
