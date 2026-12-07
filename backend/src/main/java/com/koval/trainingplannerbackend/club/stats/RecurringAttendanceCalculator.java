package com.koval.trainingplannerbackend.club.stats;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.club.ClubUserDirectory;
import com.koval.trainingplannerbackend.club.dto.ClubExtendedStatsResponse;
import com.koval.trainingplannerbackend.club.group.ClubGroup;
import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.club.recurring.RecurringSessionTemplate;
import com.koval.trainingplannerbackend.club.recurring.RecurringSessionTemplateRepository;
import com.koval.trainingplannerbackend.club.session.ClubTrainingSession;
import org.springframework.stereotype.Component;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/** Per recurring template: sign-ups and actual attendance over the last four weeks. */
@Component
public class RecurringAttendanceCalculator {

    static final DateTimeFormatter WEEK_FORMAT = DateTimeFormatter.ofPattern("dd MMM");

    private final RecurringSessionTemplateRepository recurringTemplateRepository;
    private final ClubGroupRepository clubGroupRepository;
    private final ClubUserDirectory userDirectory;

    public RecurringAttendanceCalculator(RecurringSessionTemplateRepository recurringTemplateRepository,
                                         ClubGroupRepository clubGroupRepository,
                                         ClubUserDirectory userDirectory) {
        this.recurringTemplateRepository = recurringTemplateRepository;
        this.clubGroupRepository = clubGroupRepository;
        this.userDirectory = userDirectory;
    }

    /**
     * @param attendeesBySession attendees of each past, non-cancelled session (sessions missing
     *                           from the map have not been held yet)
     */
    public List<ClubExtendedStatsResponse.RecurringTemplateAttendance> compute(
            String clubId, List<ClubTrainingSession> allClubSessions, List<String> memberIds,
            List<LocalDate> weekStarts, Map<String, Set<String>> attendeesBySession) {

        List<RecurringSessionTemplate> templates = recurringTemplateRepository.findByClubIdWithoutGpxData(clubId);
        Map<String, ClubGroup> groupMap = clubGroupRepository.findByClubId(clubId).stream()
                .collect(Collectors.toMap(ClubGroup::getId, g -> g));
        Map<String, List<ClubTrainingSession>> sessionsByTemplate = allClubSessions.stream()
                .filter(s -> s.getRecurringTemplateId() != null)
                .collect(Collectors.groupingBy(ClubTrainingSession::getRecurringTemplateId));

        Set<String> allEligibleIds = new HashSet<>();
        List<TemplateData> templateDataList = new ArrayList<>();
        for (RecurringSessionTemplate template : templates) {
            List<String> eligibleIds = memberIds;
            String clubGroupName = null;
            ClubGroup group = template.getClubGroupId() != null ? groupMap.get(template.getClubGroupId()) : null;
            if (group != null) {
                eligibleIds = group.getMemberIds();
                clubGroupName = group.getName();
            }
            allEligibleIds.addAll(eligibleIds);
            templateDataList.add(new TemplateData(template,
                    sessionsByTemplate.getOrDefault(template.getId(), List.of()), eligibleIds, clubGroupName));
        }

        Map<String, User> userMap = userDirectory.findDisplayInfo(new ArrayList<>(allEligibleIds)).stream()
                .collect(Collectors.toMap(User::getId, u -> u));
        return templateDataList.stream()
                .map(data -> buildTemplateAttendance(data, weekStarts, userMap, attendeesBySession))
                .toList();
    }

    private static ClubExtendedStatsResponse.RecurringTemplateAttendance buildTemplateAttendance(
            TemplateData data, List<LocalDate> weekStarts, Map<String, User> userMap,
            Map<String, Set<String>> attendeesBySession) {
        RecurringSessionTemplate template = data.template();
        Integer maxParticipants = template.getMaxParticipants();
        int eligibleCount = data.eligibleIds().size();

        List<ClubExtendedStatsResponse.WeekAttendance> weeks = new ArrayList<>();
        List<ClubTrainingSession> weeklySlots = new ArrayList<>();
        for (LocalDate wStart : weekStarts) {
            LocalDateTime wStartDt = wStart.atStartOfDay();
            LocalDateTime wEndDt = wStartDt.plusDays(7);
            ClubTrainingSession ws = data.sessions().stream()
                    .filter(s -> s.getScheduledAt() != null
                            && !s.getScheduledAt().isBefore(wStartDt)
                            && s.getScheduledAt().isBefore(wEndDt))
                    .findFirst().orElse(null);
            weeklySlots.add(ws);
            String label = wStart.format(WEEK_FORMAT);
            if (ws == null) {
                weeks.add(new ClubExtendedStatsResponse.WeekAttendance(label, null, false, 0, 0, 0, null));
            } else {
                int participantCount = participants(ws).size();
                int denominator = (maxParticipants != null && maxParticipants > 0) ? maxParticipants : eligibleCount;
                double fillPercent = denominator > 0
                        ? Math.round(participantCount * 1000.0 / denominator) / 10.0 : 0;
                Set<String> attendees = attendeesBySession.get(ws.getId());
                weeks.add(new ClubExtendedStatsResponse.WeekAttendance(
                        label, ws.getId(), Boolean.TRUE.equals(ws.getCancelled()),
                        participantCount, denominator, fillPercent,
                        attendees != null ? attendees.size() : null));
            }
        }

        List<ClubExtendedStatsResponse.AthletePresence> athleteGrid = new ArrayList<>();
        for (String athleteId : data.eligibleIds()) {
            List<Boolean> presence = new ArrayList<>();
            List<Boolean> attended = new ArrayList<>();
            for (ClubTrainingSession ws : weeklySlots) {
                if (ws == null || Boolean.TRUE.equals(ws.getCancelled())) {
                    presence.add(null);
                    attended.add(null);
                    continue;
                }
                presence.add(participants(ws).contains(athleteId));
                Set<String> attendees = attendeesBySession.get(ws.getId());
                attended.add(attendees != null ? attendees.contains(athleteId) : null);
            }
            Optional<User> uOpt = Optional.ofNullable(userMap.get(athleteId));
            athleteGrid.add(new ClubExtendedStatsResponse.AthletePresence(
                    athleteId,
                    uOpt.map(User::getDisplayName).orElse(athleteId),
                    uOpt.map(User::getProfilePicture).orElse(null),
                    presence, attended));
        }
        athleteGrid.sort((a, b) -> Long.compare(count(b.weekPresence()), count(a.weekPresence())));

        return new ClubExtendedStatsResponse.RecurringTemplateAttendance(
                template.getId(), template.getTitle(), template.getSport(),
                Optional.ofNullable(template.getDayOfWeek()).map(DayOfWeek::name).orElse(null),
                Optional.ofNullable(template.getTimeOfDay()).map(Object::toString).orElse(null),
                template.getClubGroupId(), data.clubGroupName(),
                maxParticipants, eligibleCount, weeks, athleteGrid);
    }

    private static long count(List<Boolean> flags) {
        return flags.stream().filter(Boolean.TRUE::equals).count();
    }

    private static List<String> participants(ClubTrainingSession s) {
        return Optional.ofNullable(s.getParticipantIds()).orElse(List.of());
    }

    private record TemplateData(RecurringSessionTemplate template, List<ClubTrainingSession> sessions,
                                List<String> eligibleIds, String clubGroupName) {}
}
