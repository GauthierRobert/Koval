package com.koval.trainingplannerbackend.club.stats;

import com.koval.trainingplannerbackend.club.dto.ClubExtendedStatsResponse;
import com.koval.trainingplannerbackend.club.dto.ClubWeeklyStatsResponse;
import com.koval.trainingplannerbackend.club.dto.LeaderboardEntry;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;

/**
 * Club statistics for the current week. Checks that the caller is an active member, then reads
 * the (briefly cached, per club and week) figures from {@link ClubStatsCalculator}.
 */
@Service
public class ClubStatsService {

    private final ClubAuthorizationService authorizationService;
    private final ClubStatsCalculator calculator;

    public ClubStatsService(ClubAuthorizationService authorizationService, ClubStatsCalculator calculator) {
        this.authorizationService = authorizationService;
        this.calculator = calculator;
    }

    public ClubWeeklyStatsResponse getWeeklyStats(String userId, String clubId) {
        authorizationService.requireActiveMember(userId, clubId);
        return calculator.weeklyStats(clubId, currentWeekStart());
    }

    public List<LeaderboardEntry> getLeaderboard(String userId, String clubId) {
        authorizationService.requireActiveMember(userId, clubId);
        return calculator.leaderboard(clubId, currentWeekStart());
    }

    public ClubExtendedStatsResponse getExtendedStats(String userId, String clubId) {
        authorizationService.requireActiveMember(userId, clubId);
        return calculator.extendedStats(clubId, currentWeekStart());
    }

    private static LocalDate currentWeekStart() {
        return LocalDate.now().with(DayOfWeek.MONDAY);
    }
}
