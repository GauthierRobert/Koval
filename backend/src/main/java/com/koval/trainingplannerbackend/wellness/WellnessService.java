package com.koval.trainingplannerbackend.wellness;

import com.koval.trainingplannerbackend.coach.AthleteAccessService;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.wellness.dto.WellnessEntryRequest;
import com.koval.trainingplannerbackend.wellness.dto.WellnessEntryResponse;
import com.koval.trainingplannerbackend.wellness.dto.WellnessTrendResponse;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Daily wellness log (HRV, resting HR, sleep, subjective scores). Athletes write their own
 * entries; a coach of the athlete may read them (resolved by {@link AthleteAccessService}).
 */
@Service
public class WellnessService {

    /** Longest range a list request may span, in days (inclusive). */
    public static final int MAX_RANGE_DAYS = 400;
    /** Default list window when no range is given. */
    static final int DEFAULT_RANGE_DAYS = 28;

    private final WellnessEntryRepository repository;
    private final AthleteAccessService athleteAccessService;
    private final Clock clock;

    public WellnessService(WellnessEntryRepository repository, AthleteAccessService athleteAccessService) {
        this.repository = repository;
        this.athleteAccessService = athleteAccessService;
        this.clock = Clock.systemUTC();
    }

    /** Create or replace the caller's entry for {@code date}. Dates more than a day ahead are refused. */
    public WellnessEntryResponse upsertEntry(String userId, LocalDate date, WellnessEntryRequest request) {
        if (date.isAfter(today().plusDays(1))) {
            throw new ValidationException("Wellness entries cannot be logged for future days", "WELLNESS_FUTURE_DATE");
        }
        WellnessEntry entry = repository.findByUserIdAndDate(userId, date).orElseGet(() -> {
            WellnessEntry e = new WellnessEntry();
            e.setUserId(userId);
            e.setDate(date);
            e.setCreatedAt(Instant.now(clock));
            return e;
        });
        apply(entry, request);
        entry.setUpdatedAt(Instant.now(clock));
        try {
            return WellnessEntryResponse.from(repository.save(entry));
        } catch (DuplicateKeyException e) {
            // A concurrent first save for the same day won the unique index: update that one.
            WellnessEntry existing = repository.findByUserIdAndDate(userId, date).orElseThrow(() -> e);
            apply(existing, request);
            existing.setUpdatedAt(Instant.now(clock));
            return WellnessEntryResponse.from(repository.save(existing));
        }
    }

    /** Delete the caller's entry for {@code date}. */
    public void deleteEntry(String userId, LocalDate date) {
        if (repository.deleteByUserIdAndDate(userId, date) == 0) {
            throw new ResourceNotFoundException("Wellness entry", date.toString());
        }
    }

    /**
     * Entries of {@code athleteId} (blank = the caller) between {@code from} and {@code to}
     * inclusive, oldest first. Defaults to the last {@value #DEFAULT_RANGE_DAYS} days.
     */
    public List<WellnessEntryResponse> listEntries(String callerId, String athleteId, LocalDate from, LocalDate to) {
        String subjectId = resolveReadable(callerId, athleteId);
        LocalDate end = to != null ? to : today();
        LocalDate start = from != null ? from : end.minusDays(DEFAULT_RANGE_DAYS - 1L);
        validateRange(start, end);
        return load(subjectId, start, end).stream().map(WellnessEntryResponse::from).toList();
    }

    /** 7/28-day averages, HRV and resting-HR baselines and the readiness signal as of {@code asOf}. */
    public WellnessTrendResponse getTrend(String callerId, String athleteId, LocalDate asOf) {
        String subjectId = resolveReadable(callerId, athleteId);
        LocalDate day = asOf != null ? asOf : today();
        List<WellnessEntry> entries = load(subjectId, day.minusDays(WellnessTrendCalculator.TREND_DAYS - 1L), day);
        return WellnessTrendCalculator.compute(entries, day);
    }

    private String resolveReadable(String callerId, String athleteId) {
        return athleteAccessService.resolveSubject(callerId, athleteId).subjectId();
    }

    private List<WellnessEntry> load(String userId, LocalDate from, LocalDate to) {
        return repository.findByUserIdAndDateBetweenOrderByDateAsc(userId, from.minusDays(1), to.plusDays(1));
    }

    static void validateRange(LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw new ValidationException("'from' must be on or before 'to'", "INVALID_DATE_RANGE");
        }
        if (ChronoUnit.DAYS.between(from, to) + 1 > MAX_RANGE_DAYS) {
            throw new ValidationException("Date range cannot exceed " + MAX_RANGE_DAYS + " days", "DATE_RANGE_TOO_LARGE");
        }
    }

    private static void apply(WellnessEntry entry, WellnessEntryRequest r) {
        entry.setHrvRmssd(r.hrvRmssd());
        entry.setRestingHr(r.restingHr());
        entry.setSleepHours(r.sleepHours());
        entry.setSleepQuality(r.sleepQuality());
        entry.setFatigue(r.fatigue());
        entry.setSoreness(r.soreness());
        entry.setStress(r.stress());
        entry.setMood(r.mood());
        entry.setNotes(r.notes() == null || r.notes().isBlank() ? null : r.notes().trim());
    }

    private LocalDate today() {
        return LocalDate.now(clock);
    }
}
