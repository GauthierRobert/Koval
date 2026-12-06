package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.club.dto.ClubSummaryResponse;
import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.dto.ClubWeeklyStatsResponse;
import com.koval.trainingplannerbackend.club.dto.LeaderboardEntry;
import com.koval.trainingplannerbackend.club.stats.ClubStatsService;
import com.koval.trainingplannerbackend.club.ClubService;
import com.koval.trainingplannerbackend.club.dto.ClubDetailResponse;
import com.koval.trainingplannerbackend.club.dto.ClubMemberResponse;
import com.koval.trainingplannerbackend.club.dto.CreateRecurringSessionRequest;
import com.koval.trainingplannerbackend.club.dto.CreateSessionRequest;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipService;
import com.koval.trainingplannerbackend.club.recurring.RecurringSessionService;
import com.koval.trainingplannerbackend.club.recurring.RecurringSessionTemplate;
import com.koval.trainingplannerbackend.club.session.ClubSessionService;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import com.koval.trainingplannerbackend.club.session.SessionParticipationService;
import com.koval.trainingplannerbackend.club.session.SessionTrainingLinkService;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * MCP tool adapter for club management operations.
 */
@Service
public class McpClubTools {

    private final ClubSessionService sessionService;
    private final SessionTrainingLinkService trainingLinkService;
    private final RecurringSessionService recurringService;
    private final ClubMembershipService membershipService;
    private final ClubService clubService;
    private final SessionParticipationService participationService;
    private final ClubStatsService statsService;
    private final UserService userService;

    public McpClubTools(ClubSessionService sessionService,
                        SessionTrainingLinkService trainingLinkService,
                        RecurringSessionService recurringService,
                        ClubMembershipService membershipService,
                        ClubService clubService,
                        SessionParticipationService participationService,
                        ClubStatsService statsService,
                        UserService userService) {
        this.statsService = statsService;
        this.userService = userService;
        this.sessionService = sessionService;
        this.trainingLinkService = trainingLinkService;
        this.recurringService = recurringService;
        this.membershipService = membershipService;
        this.clubService = clubService;
        this.participationService = participationService;
    }

    private static final int MAX_SESSION_WINDOW_DAYS = 180;
    private static final int MAX_MEMBER_LIST_SIZE = 200;
    private static final int MAX_LEADERBOARD_SIZE = 20;

    @Tool(description = "List the clubs the current user belongs to (or has asked to join): id, name, "
            + "description, visibility (PUBLIC/PRIVATE) and membership status (ACTIVE or PENDING). Call this "
            + "first to get the clubId every other club tool needs. Use getClub for the user's role in a club.")
    public List<ClubSummaryResponse> listMyClubs() {
        return clubService.getUserClubs(SecurityUtils.getCurrentUserId());
    }

    @Tool(description = "List club training sessions in a date range. Returns each session with title, sport, date/time, location, participant count, whether it is cancelled (and why), and the structured workouts linked to it (trainingId for getTraining). The window is capped at 180 days; pass a tighter range for large clubs to avoid noisy results.")
    public Object listClubSessions(
            @ToolParam(description = "Club ID (from listMyClubs)") String clubId,
            @ToolParam(description = "Start date (YYYY-MM-DD)") LocalDate from,
            @ToolParam(description = "End date (YYYY-MM-DD)") LocalDate to) {
        if (clubId == null || clubId.isBlank()) return "Error: clubId is required.";
        if (from == null || to == null) return "Error: from and to dates are required.";
        if (to.isBefore(from)) return "Error: 'to' must be on or after 'from'.";
        if (java.time.temporal.ChronoUnit.DAYS.between(from, to) > MAX_SESSION_WINDOW_DAYS) {
            return "Error: range too wide — maximum " + MAX_SESSION_WINDOW_DAYS + " days. Narrow the window and call again.";
        }

        String userId = SecurityUtils.getCurrentUserId();
        List<ClubTrainingSession> sessions = sessionService.listSessions(
                userId, clubId, from.atStartOfDay(), to.plusDays(1).atStartOfDay());
        return sessions.stream().map(ClubSessionSummary::from).toList();
    }

    @Tool(description = "Create a one-off club session (group ride, run, swim) and notify club members. "
            + "Requires OWNER, ADMIN or COACH role in the club. Optionally attach a structured workout "
            + "(trainingId from createTraining or queryTrainings) and restrict it to a club group. "
            + "Returns the created session (id, title, date, linked workouts).")
    public Object createClubSession(
            @ToolParam(description = "Club ID (from listMyClubs)") String clubId,
            @ToolParam(description = "Session title") String title,
            @ToolParam(description = "Sport: CYCLING, RUNNING, SWIMMING, or BRICK") String sport,
            @ToolParam(description = "Start date and time, local (ISO-8601, e.g. 2026-12-19T10:00)") LocalDateTime scheduledAt,
            @ToolParam(required = false, description = "Duration in minutes (optional)") Integer durationMinutes,
            @ToolParam(required = false, description = "Meeting point / location (optional)") String location,
            @ToolParam(required = false, description = "Description shown to members (optional)") String description,
            @ToolParam(required = false, description = "Training ID to attach as the session's structured workout (optional)") String trainingId,
            @ToolParam(required = false, description = "Club group ID to restrict the session to (optional; omit for the whole club)") String clubGroupId,
            @ToolParam(required = false, description = "Maximum participants (optional; omit for unlimited)") Integer maxParticipants) {
        if (clubId == null || clubId.isBlank()) return "Error: clubId is required.";
        if (title == null || title.isBlank()) return "Error: title is required.";
        if (scheduledAt == null) return "Error: scheduledAt is required.";
        String userId = SecurityUtils.getCurrentUserId();
        var req = new CreateSessionRequest(null, title, sport, scheduledAt, location, null, null, description,
                trainingId, maxParticipants, durationMinutes, clubGroupId, userId, null, null, null);
        return ClubSessionSummary.from(sessionService.createSession(userId, clubId, req));
    }

    @Tool(description = "Create a weekly recurring club session (e.g. every Tuesday 18:30). Occurrences are "
            + "generated automatically until endDate (or indefinitely). Requires OWNER, ADMIN or COACH role in the club. "
            + "Returns the recurring template (id, title, day, time).")
    public Object createRecurringSession(
            @ToolParam(description = "Club ID (from listMyClubs)") String clubId,
            @ToolParam(description = "Session title") String title,
            @ToolParam(description = "Sport: CYCLING, RUNNING, SWIMMING, or BRICK") String sport,
            @ToolParam(description = "Day of week: MONDAY ... SUNDAY") DayOfWeek dayOfWeek,
            @ToolParam(description = "Local start time (HH:mm, e.g. 18:30)") LocalTime timeOfDay,
            @ToolParam(required = false, description = "Last date of the series (YYYY-MM-DD, optional; omit for no end)") LocalDate endDate,
            @ToolParam(required = false, description = "Duration in minutes (optional)") Integer durationMinutes,
            @ToolParam(required = false, description = "Meeting point / location (optional)") String location,
            @ToolParam(required = false, description = "Description shown to members (optional)") String description,
            @ToolParam(required = false, description = "Training ID to attach to every occurrence (optional)") String trainingId,
            @ToolParam(required = false, description = "Club group ID to restrict the series to (optional; omit for the whole club)") String clubGroupId,
            @ToolParam(required = false, description = "Maximum participants per occurrence (optional; omit for unlimited)") Integer maxParticipants) {
        if (clubId == null || clubId.isBlank()) return "Error: clubId is required.";
        if (title == null || title.isBlank()) return "Error: title is required.";
        if (dayOfWeek == null) return "Error: dayOfWeek is required.";
        if (timeOfDay == null) return "Error: timeOfDay is required.";
        String userId = SecurityUtils.getCurrentUserId();
        var req = new CreateRecurringSessionRequest(null, title, sport, dayOfWeek, timeOfDay, location, null, null,
                description, trainingId, maxParticipants, durationMinutes, clubGroupId, userId, null, null, null, endDate);
        return RecurringTemplateSummary.from(recurringService.createTemplate(userId, clubId, req));
    }

    @Tool(description = "Register the current user for a club session (RSVP). Requires active club membership; "
            + "group-restricted sessions only accept that group's members until they open to all. When the session "
            + "is full the user is put on the waiting list. Returns the updated session.")
    public Object joinClubSession(
            @ToolParam(description = "Session ID (from listClubSessions)") String sessionId) {
        if (sessionId == null || sessionId.isBlank()) return "Error: sessionId is required.";
        return ClubSessionSummary.from(participationService.joinSession(SecurityUtils.getCurrentUserId(), sessionId));
    }

    @Tool(description = "Cancel the current user's registration for a club session (un-RSVP, or leave the waiting list). "
            + "Returns the updated session.")
    public Object leaveClubSession(
            @ToolParam(description = "Session ID (from listClubSessions)") String sessionId) {
        if (sessionId == null || sessionId.isBlank()) return "Error: sessionId is required.";
        return ClubSessionSummary.from(
                participationService.cancelSessionParticipation(SecurityUtils.getCurrentUserId(), sessionId));
    }

    @Tool(description = "Cancel a club session and notify its participants; the session stays listed as "
            + "cancelled with the reason. Requires OWNER, ADMIN or COACH role in the club. Returns a confirmation.")
    public String cancelSession(
            @ToolParam(description = "Club ID (from listMyClubs)") String clubId,
            @ToolParam(description = "Session ID to cancel") String sessionId,
            @ToolParam(description = "Cancellation reason") String reason) {
        if (clubId == null || clubId.isBlank()) return "Error: clubId is required.";
        if (sessionId == null || sessionId.isBlank()) return "Error: sessionId is required.";
        String userId = SecurityUtils.getCurrentUserId();
        sessionService.cancelEntireSession(userId, clubId, sessionId, reason);
        return "Session cancelled.";
    }

    @Tool(description = "List active club members with their roles (OWNER, ADMIN, COACH, MEMBER). "
            + "Each member is identified by an anonymous alias (e.g. SwiftOtter-42), never by real "
            + "name. For very large clubs the list is truncated to the first 200 members; ask for a "
            + "specific alias or role if you need more.")
    public Object listClubMembers(
            @ToolParam(description = "Club ID (from listMyClubs)") String clubId) {
        if (clubId == null || clubId.isBlank()) return "Error: clubId is required.";
        String userId = SecurityUtils.getCurrentUserId();
        List<ClubMemberResponse> members = membershipService.getMembers(userId, clubId);
        List<ClubMemberResponse> capped = members.size() <= MAX_MEMBER_LIST_SIZE
                ? members : members.subList(0, MAX_MEMBER_LIST_SIZE);
        return capped.stream().map(ClubMemberSummary::from).toList();
    }

    /**
     * MCP-only club member projection: alias only. Mirrors {@link ClubMemberResponse} minus
     * the real name / avatar so the MCP tool cannot leak PII even if the REST DTO grows.
     */
    public record ClubMemberSummary(String membershipId, String userId, String alias,
                                    String role, java.time.LocalDateTime joinedAt,
                                    List<String> groups) {
        public static ClubMemberSummary from(ClubMemberResponse m) {
            return new ClubMemberSummary(m.membershipId(), m.userId(), m.alias(),
                    m.role() != null ? m.role().name() : null,
                    m.joinedAt(), m.groups());
        }
    }

    @Tool(description = "Get this week's club activity (Monday to now): total swim/bike/run kilometres, number "
            + "of completed sessions, member count, and the TSS (Training Stress Score) leaderboard of members "
            + "who trained (rank, alias, weekly TSS, session count; top 20). Members are identified by their "
            + "anonymous alias, never by real name. Requires active membership of the club.")
    public ClubWeekStats getClubStats(
            @ToolParam(description = "Club ID (from listMyClubs)") String clubId) {
        if (clubId == null || clubId.isBlank()) throw new IllegalArgumentException("clubId is required.");
        String userId = SecurityUtils.getCurrentUserId();
        ClubWeeklyStatsResponse week = statsService.getWeeklyStats(userId, clubId);
        List<LeaderboardEntry> board = statsService.getLeaderboard(userId, clubId);
        List<LeaderboardEntry> top = board.size() <= MAX_LEADERBOARD_SIZE ? board : board.subList(0, MAX_LEADERBOARD_SIZE);
        Map<String, String> aliases = userService.findAllById(top.stream().map(LeaderboardEntry::userId).toList())
                .stream()
                .filter(u -> u.getAlias() != null)
                .collect(Collectors.toMap(User::getId, User::getAlias, (a, b) -> a));
        List<LeaderboardRow> rows = top.stream()
                .map(e -> new LeaderboardRow(e.rank(), aliases.getOrDefault(e.userId(), "Member-" + e.rank()),
                        Math.round(e.weeklyTss()), e.sessionCount()))
                .toList();
        return new ClubWeekStats(round1(week.totalSwimKm()), round1(week.totalBikeKm()), round1(week.totalRunKm()),
                week.totalSessions(), week.memberCount(), rows);
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    /** MCP-only club week stats: aliases instead of real names / avatars. */
    public record ClubWeekStats(double swimKm, double bikeKm, double runKm, int sessions, int memberCount,
                                List<LeaderboardRow> leaderboard) {}

    public record LeaderboardRow(int rank, String alias, long weeklyTss, int sessionCount) {}

    @Tool(description = "Get full detail of a single club: name, description, location, logo, visibility, member count, owner, and the current user's membership status/role within it. For a PRIVATE club the user is not an active member of, location, owner and creation date are omitted.")
    public ClubDetailResponse getClub(
            @ToolParam(description = "Club ID (from listMyClubs)") String clubId) {
        if (clubId == null || clubId.isBlank()) throw new IllegalArgumentException("clubId is required.");
        String userId = SecurityUtils.getCurrentUserId();
        return clubService.getClubDetail(clubId, userId);
    }

    @Tool(description = "Link a training workout to a club session so participants can follow the structured workout. "
            + "Requires COACH, ADMIN or OWNER role in the club; the session must belong to that club. "
            + "Linking shares the training with the whole club, so the training must be one the user owns "
            + "(or coaches the owner of), unless it is already shared with this club.")
    public String linkTrainingToSession(
            @ToolParam(description = "Club ID (from listMyClubs)") String clubId,
            @ToolParam(description = "Session ID") String sessionId,
            @ToolParam(description = "Training ID to link") String trainingId,
            @ToolParam(required = false, description = "Club group ID for group-specific link, null for all") String clubGroupId) {
        if (clubId == null || clubId.isBlank()) return "Error: clubId is required.";
        if (sessionId == null || sessionId.isBlank()) return "Error: sessionId is required.";
        if (trainingId == null || trainingId.isBlank()) return "Error: trainingId is required.";
        String userId = SecurityUtils.getCurrentUserId();
        trainingLinkService.linkTrainingToSession(userId, clubId, sessionId, trainingId, clubGroupId);
        return "Training linked to session.";
    }

    public record ClubSessionSummary(String id, String title, String sport, String scheduledAt,
                                      String location, String description, Integer maxParticipants,
                                      Integer durationMinutes, int participantCount,
                                      boolean cancelled, String cancellationReason,
                                      List<LinkedWorkout> linkedWorkouts) {
        public static ClubSessionSummary from(ClubTrainingSession s) {
            List<LinkedWorkout> linked = Optional.ofNullable(s.getLinkedTrainings()).orElse(List.of()).stream()
                    .map(l -> new LinkedWorkout(l.getTrainingId(), l.getTrainingTitle(), l.getClubGroupName()))
                    .toList();
            if (linked.isEmpty() && s.getLinkedTrainingId() != null) { // sessions linked before per-group links
                linked = List.of(new LinkedWorkout(s.getLinkedTrainingId(), s.getLinkedTrainingTitle(), null));
            }
            return new ClubSessionSummary(
                    s.getId(), s.getTitle(), s.getSport(),
                    Optional.ofNullable(s.getScheduledAt()).map(LocalDateTime::toString).orElse(null),
                    s.getLocation(), s.getDescription(), s.getMaxParticipants(),
                    s.getDurationMinutes(),
                    Optional.ofNullable(s.getParticipantIds()).map(List::size).orElse(0),
                    Boolean.TRUE.equals(s.getCancelled()), s.getCancellationReason(), linked);
        }
    }

    /** A structured workout attached to a club session; groupName null = whole club. Read it with getTraining. */
    public record LinkedWorkout(String trainingId, String title, String groupName) {}

    public record RecurringTemplateSummary(String id, String title, String sport,
                                            String dayOfWeek, String timeOfDay) {
        public static RecurringTemplateSummary from(RecurringSessionTemplate t) {
            return new RecurringTemplateSummary(
                    t.getId(), t.getTitle(), t.getSport(),
                    Optional.ofNullable(t.getDayOfWeek()).map(DayOfWeek::name).orElse(null),
                    Optional.ofNullable(t.getTimeOfDay()).map(LocalTime::toString).orElse(null));
        }
    }
}
