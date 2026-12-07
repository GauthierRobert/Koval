package com.koval.trainingplannerbackend.club.stats;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.club.ClubUserDirectory;
import com.koval.trainingplannerbackend.club.dto.ClubExtendedStatsResponse;
import com.koval.trainingplannerbackend.club.dto.ClubWeeklyStatsResponse;
import com.koval.trainingplannerbackend.club.dto.LeaderboardEntry;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipService;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSessionRepository;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * Computes club statistics for a given week. Results are cached for a few minutes per
 * (club, week start): callers must check the caller's club access before calling, because the
 * cache key does not include the caller.
 */
@Component
public class ClubStatsCalculator {

    private final ClubTrainingSessionRepository sessionRepository;
    private final MemberSessionStatQuery sessionStatQuery;
    private final ClubUserDirectory userDirectory;
    private final ClubMembershipService clubMembershipService;
    private final RecurringAttendanceCalculator recurringAttendanceCalculator;

    public ClubStatsCalculator(ClubTrainingSessionRepository sessionRepository,
                               MemberSessionStatQuery sessionStatQuery,
                               ClubUserDirectory userDirectory,
                               ClubMembershipService clubMembershipService,
                               RecurringAttendanceCalculator recurringAttendanceCalculator) {
        this.sessionRepository = sessionRepository;
        this.sessionStatQuery = sessionStatQuery;
        this.userDirectory = userDirectory;
        this.clubMembershipService = clubMembershipService;
        this.recurringAttendanceCalculator = recurringAttendanceCalculator;
    }

    @Cacheable(value = "clubWeeklyStats", key = "#clubId + ':' + #weekStart")
    public ClubWeeklyStatsResponse weeklyStats(String clubId, LocalDate weekStart) {
        List<String> memberIds = clubMembershipService.getActiveMemberIds(clubId);
        LocalDateTime start = weekStart.atStartOfDay();
        List<MemberSessionStat> sessions = sessionStatQuery.findForUsers(memberIds, start, start.plusDays(7));

        double swimKm = 0, bikeKm = 0, runKm = 0;
        for (MemberSessionStat s : sessions) {
            double km = s.blockDistanceMeters() / 1000.0;
            String sport = s.sportType();
            if ("SWIMMING".equalsIgnoreCase(sport)) swimKm += km;
            else if ("CYCLING".equalsIgnoreCase(sport)) bikeKm += km;
            else if ("RUNNING".equalsIgnoreCase(sport)) runKm += km;
        }
        return new ClubWeeklyStatsResponse(swimKm, bikeKm, runKm, sessions.size(), memberIds.size());
    }

    @Cacheable(value = "clubLeaderboard", key = "#clubId + ':' + #weekStart")
    public List<LeaderboardEntry> leaderboard(String clubId, LocalDate weekStart) {
        List<String> memberIds = clubMembershipService.getActiveMemberIds(clubId);
        LocalDateTime start = weekStart.atStartOfDay();
        List<MemberSessionStat> sessions = sessionStatQuery.findForUsers(memberIds, start, start.plusDays(7));

        Map<String, Double> tssMap = new LinkedHashMap<>();
        Map<String, Integer> countMap = new LinkedHashMap<>();
        for (MemberSessionStat s : sessions) {
            tssMap.merge(s.userId(), s.tssOrZero(), Double::sum);
            countMap.merge(s.userId(), 1, Integer::sum);
        }
        List<Map.Entry<String, Double>> sorted = new ArrayList<>(tssMap.entrySet());
        sorted.sort((a, b) -> Double.compare(b.getValue(), a.getValue()));

        Map<String, User> userMap = usersById(sorted.stream().map(Map.Entry::getKey).toList());
        return IntStream.range(0, sorted.size())
                .mapToObj(i -> {
                    String uid = sorted.get(i).getKey();
                    Optional<User> uOpt = Optional.ofNullable(userMap.get(uid));
                    return new LeaderboardEntry(uid,
                            uOpt.map(User::getDisplayName).orElse(uid),
                            uOpt.map(User::getProfilePicture).orElse(null),
                            sorted.get(i).getValue(), countMap.getOrDefault(uid, 0), i + 1);
                })
                .toList();
    }

    @Cacheable(value = "clubExtendedStats", key = "#clubId + ':' + #weekStart")
    public ClubExtendedStatsResponse extendedStats(String clubId, LocalDate weekStart) {
        List<String> memberIds = clubMembershipService.getActiveMemberIds(clubId);
        int memberCount = memberIds.size();

        LocalDateTime weekStartDt = weekStart.atStartOfDay();
        LocalDateTime weekEndDt = weekStartDt.plusDays(7);
        LocalDateTime fourWeeksAgo = weekStart.minusWeeks(4).atStartOfDay();
        List<LocalDate> weekStarts = buildPastFourWeekStarts(weekStart);

        List<ClubTrainingSession> allClubSessions = sessionRepository
                .findByClubIdAndScheduledAtBetween(clubId, fourWeeksAgo, weekEndDt);
        List<ClubTrainingSession> nonCancelledSessions = allClubSessions.stream()
                .filter(s -> !Boolean.TRUE.equals(s.getCancelled())).toList();
        LocalDateTime now = LocalDateTime.now();
        List<ClubTrainingSession> pastClubSessions = nonCancelledSessions.stream()
                .filter(s -> s.getScheduledAt() != null && s.getScheduledAt().isBefore(now))
                .toList();

        // Members plus anyone who signed up (open sessions can have non-member participants).
        Set<String> userIds = new HashSet<>(memberIds);
        pastClubSessions.forEach(s -> userIds.addAll(participants(s)));
        // The attendance window can reach past the end of the week for late sessions.
        List<MemberSessionStat> loaded = sessionStatQuery.findForUsers(
                userIds, fourWeeksAgo, weekEndDt.plus(AttendanceMatcher.WINDOW).plusDays(1));
        Set<String> memberSet = new HashSet<>(memberIds);
        List<MemberSessionStat> memberSessions = filterBetween(
                loaded.stream().filter(s -> memberSet.contains(s.userId())).toList(),
                MemberSessionStat::completedAt, fourWeeksAgo, weekEndDt);
        List<MemberSessionStat> weeklySessions = filterBetween(memberSessions,
                MemberSessionStat::completedAt, weekStartDt, weekEndDt);

        Map<String, List<MemberSessionStat>> completedByUser = AttendanceMatcher.byUser(loaded);
        Map<String, Set<String>> attendeesBySession = new HashMap<>();
        for (ClubTrainingSession s : pastClubSessions) {
            attendeesBySession.put(s.getId(), AttendanceMatcher.attendees(s, completedByUser));
        }

        WeeklyVolume volume = computeWeeklyVolume(weeklySessions);
        int clubSessionsThisWeek = filterBetween(nonCancelledSessions,
                ClubTrainingSession::getScheduledAt, weekStartDt, weekEndDt).size();
        AttendanceSummary attendance = summarizeAttendance(pastClubSessions, attendeesBySession, memberCount);

        List<ClubExtendedStatsResponse.RecurringTemplateAttendance> recurringAttendance =
                recurringAttendanceCalculator.compute(clubId, allClubSessions, memberIds, weekStarts,
                        attendeesBySession);
        List<ClubExtendedStatsResponse.WeeklyTrend> weeklyTrends = computeWeeklyTrends(
                weekStarts, memberSessions, pastClubSessions, attendeesBySession, memberCount);

        double avgTssPerMember = memberCount > 0 ? volume.totalTss() / memberCount : 0;
        return new ClubExtendedStatsResponse(
                volume.swimKm(), volume.bikeKm(), volume.runKm(),
                weeklySessions.size(), memberCount,
                round1(volume.totalDurationHours()),
                round1(volume.totalTss()),
                round3(attendance.attendanceRate()),
                clubSessionsThisWeek,
                recurringAttendance,
                computeSportDistribution(weeklySessions), round1(avgTssPerMember),
                weeklyTrends, computeMostActive(weeklySessions),
                round3(attendance.signUpRate()),
                round3(attendance.showUpRate()),
                attendance.signUps(), attendance.attended());
    }

    /** Sign-up and attendance rates over past club sessions. */
    record AttendanceSummary(double signUpRate, double attendanceRate, double showUpRate,
                             int signUps, int attended) {}

    static AttendanceSummary summarizeAttendance(List<ClubTrainingSession> pastSessions,
                                                 Map<String, Set<String>> attendeesBySession,
                                                 int memberCount) {
        int signUps = 0;
        int attended = 0;
        for (ClubTrainingSession s : pastSessions) {
            signUps += participants(s).size();
            attended += attendeesBySession.getOrDefault(s.getId(), Set.of()).size();
        }
        if (pastSessions.isEmpty() || memberCount <= 0) {
            return new AttendanceSummary(0, 0, signUps > 0 ? (double) attended / signUps : 0, signUps, attended);
        }
        double denominator = (double) pastSessions.size() * memberCount;
        return new AttendanceSummary(signUps / denominator, attended / denominator,
                signUps > 0 ? (double) attended / signUps : 0, signUps, attended);
    }

    private static List<String> participants(ClubTrainingSession s) {
        return Optional.ofNullable(s.getParticipantIds()).orElse(List.of());
    }

    private static List<LocalDate> buildPastFourWeekStarts(LocalDate currentWeekStart) {
        List<LocalDate> starts = new ArrayList<>(4);
        for (int w = 3; w >= 0; w--) starts.add(currentWeekStart.minusWeeks(w));
        return starts;
    }

    static <T> List<T> filterBetween(List<T> items, Function<T, LocalDateTime> at,
                                     LocalDateTime startInclusive, LocalDateTime endExclusive) {
        return items.stream()
                .filter(s -> {
                    LocalDateTime t = at.apply(s);
                    return t != null && !t.isBefore(startInclusive) && t.isBefore(endExclusive);
                })
                .toList();
    }

    private static WeeklyVolume computeWeeklyVolume(List<MemberSessionStat> weeklySessions) {
        double swim = 0, bike = 0, run = 0, tss = 0;
        long durationSec = 0;
        for (MemberSessionStat s : weeklySessions) {
            double km = s.distanceMeters() / 1000.0;
            String sportKey = Optional.ofNullable(s.sportType()).map(String::toUpperCase).orElse("");
            switch (sportKey) {
                case "SWIMMING" -> swim += km;
                case "CYCLING" -> bike += km;
                case "RUNNING" -> run += km;
                default -> { /* unknown/null sport: skip distance bucket */ }
            }
            tss += s.tssOrZero();
            durationSec += s.effectiveDurationSec();
        }
        return new WeeklyVolume(swim, bike, run, tss, durationSec / 3600.0);
    }

    private static Map<String, Double> computeSportDistribution(List<MemberSessionStat> weeklySessions) {
        Map<String, Long> counts = weeklySessions.stream()
                .filter(s -> s.sportType() != null)
                .collect(Collectors.groupingBy(MemberSessionStat::sportType, Collectors.counting()));
        long total = counts.values().stream().mapToLong(Long::longValue).sum();
        return counts.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue(), a.getValue()))
                .collect(Collectors.toMap(Map.Entry::getKey,
                        e -> total > 0 ? Math.round(e.getValue() * 1000.0 / total) / 10.0 : 0,
                        (a, b) -> a, LinkedHashMap::new));
    }

    private static List<ClubExtendedStatsResponse.WeeklyTrend> computeWeeklyTrends(
            List<LocalDate> weekStarts, List<MemberSessionStat> memberSessions,
            List<ClubTrainingSession> pastClubSessions, Map<String, Set<String>> attendeesBySession,
            int memberCount) {
        List<ClubExtendedStatsResponse.WeeklyTrend> trends = new ArrayList<>();
        for (LocalDate wStart : weekStarts) {
            LocalDateTime wStartDt = wStart.atStartOfDay();
            LocalDateTime wEndDt = wStartDt.plusDays(7);
            List<MemberSessionStat> wSessions = filterBetween(
                    memberSessions, MemberSessionStat::completedAt, wStartDt, wEndDt);
            double wTss = wSessions.stream().mapToDouble(MemberSessionStat::tssOrZero).sum();
            double wHours = wSessions.stream().mapToInt(MemberSessionStat::effectiveDurationSec).sum() / 3600.0;
            AttendanceSummary wAttendance = summarizeAttendance(filterBetween(
                    pastClubSessions, ClubTrainingSession::getScheduledAt, wStartDt, wEndDt),
                    attendeesBySession, memberCount);

            String label = wStart.format(RecurringAttendanceCalculator.WEEK_FORMAT) + " - "
                    + wStart.plusDays(6).format(RecurringAttendanceCalculator.WEEK_FORMAT);
            trends.add(new ClubExtendedStatsResponse.WeeklyTrend(
                    label, round1(wTss), round1(wHours), wSessions.size(),
                    round3(wAttendance.attendanceRate()), round3(wAttendance.signUpRate())));
        }
        return trends;
    }

    private List<ClubExtendedStatsResponse.MemberHighlight> computeMostActive(List<MemberSessionStat> weeklySessions) {
        Map<String, MemberActivity> stats = new LinkedHashMap<>();
        for (MemberSessionStat s : weeklySessions) {
            stats.merge(s.userId(),
                    new MemberActivity(s.effectiveDurationSec(), 1, Math.round(s.tssOrZero())),
                    MemberActivity::plus);
        }
        List<String> activeIds = stats.entrySet().stream()
                .sorted((a, b) -> Long.compare(b.getValue().durationSec(), a.getValue().durationSec()))
                .limit(5).map(Map.Entry::getKey).toList();
        Map<String, User> userMap = usersById(activeIds);
        return activeIds.stream().map(uid -> {
            MemberActivity a = stats.get(uid);
            Optional<User> uOpt = Optional.ofNullable(userMap.get(uid));
            return new ClubExtendedStatsResponse.MemberHighlight(
                    uid,
                    uOpt.map(User::getDisplayName).orElse(uid),
                    uOpt.map(User::getProfilePicture).orElse(null),
                    Math.round(a.durationSec() / 360.0) / 10.0,
                    a.count(), a.tss());
        }).toList();
    }

    private Map<String, User> usersById(List<String> ids) {
        return userDirectory.findDisplayInfo(ids).stream().collect(Collectors.toMap(User::getId, u -> u));
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private static double round3(double v) {
        return Math.round(v * 1000.0) / 1000.0;
    }

    private record WeeklyVolume(double swimKm, double bikeKm, double runKm,
                                double totalTss, double totalDurationHours) {}

    private record MemberActivity(long durationSec, int count, long tss) {
        MemberActivity plus(MemberActivity other) {
            return new MemberActivity(durationSec + other.durationSec,
                    count + other.count, tss + other.tss);
        }
    }
}
