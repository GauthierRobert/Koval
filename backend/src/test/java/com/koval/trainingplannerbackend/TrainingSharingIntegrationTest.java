package com.koval.trainingplannerbackend;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End-to-end coverage of how a training travels from its author to other users, through the REST API:
 *
 * <ul>
 *   <li><b>Coach → athlete</b>: direct assignment to roster athletes, plan activation, and what the
 *       athlete may (read, duplicate, schedule) and may not (edit, delete) do with what they received.</li>
 *   <li><b>Club → members</b>: trainings shared with a club ({@code clubIds}), assignments from a club,
 *       trainings linked to club sessions (club-level and per club group), and revocation when the
 *       member leaves or the session is cancelled.</li>
 *   <li><b>Personal</b>: a private training stays private; sharing targets are validated against the
 *       caller.</li>
 * </ul>
 *
 * Every scenario checks both sides: the recipient sees the training in {@code /api/trainings/received}
 * (or {@code /club-trainings}) and can open it, and an outsider can neither list nor open it.
 */
class TrainingSharingIntegrationTest extends BaseIntegrationTest {

    private static final String COACH = "share-coach";
    private static final String RIVAL_COACH = "share-rival-coach";
    private static final String ATHLETE = "share-athlete";
    private static final String ATHLETE_2 = "share-athlete-2";
    private static final String OUTSIDER = "share-outsider";

    private String coachToken;
    private String rivalCoachToken;
    private String athleteToken;
    private String athlete2Token;
    private String outsiderToken;

    @BeforeEach
    void loginEveryone() throws Exception {
        coachToken = loginCoach(COACH);
        rivalCoachToken = loginCoach(RIVAL_COACH);
        athleteToken = loginAthlete(ATHLETE);
        athlete2Token = loginAthlete(ATHLETE_2);
        outsiderToken = loginAthlete(OUTSIDER);
    }

    // ═════════════════════════════════════════════════════════════════════════════════════
    // Coach → athlete
    // ═════════════════════════════════════════════════════════════════════════════════════

    @Nested
    @DisplayName("Coach → athlete")
    class CoachSharing {

        @Test
        @DisplayName("Assigned training reaches the athlete: received list, detail, and calendar")
        void assign_givenRosterAthlete_athleteReceivesReadsAndSchedules() throws Exception {
            String groupId = addToCoachRoster(coachToken, athleteToken, "Elite");
            String trainingId = createTraining(coachToken, "Threshold 3x10");
            LocalDate date = LocalDate.now().plusDays(2);

            assign(coachToken, trainingId, List.of(ATHLETE), date, groupId, null).andExpect(status().isOk());

            receivedEntries(athleteToken)
                    .andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].trainingId").value(trainingId))
                    .andExpect(jsonPath("$[0].origin").value("COACH_GROUP"))
                    .andExpect(jsonPath("$[0].originName").value("elite")) // group names are stored lowercased
                    .andExpect(jsonPath("$[0].assignedByName").value(COACH + "-name"));

            getTraining(athleteToken, trainingId)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.title").value("Threshold 3x10"));

            mockMvc.perform(get("/api/schedule")
                            .header("Authorization", bearer(athleteToken))
                            .param("start", date.minusDays(1).toString())
                            .param("end", date.plusDays(1).toString()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[?(@.trainingId=='%s')]".formatted(trainingId), hasSize(1)))
                    .andExpect(jsonPath("$[?(@.trainingId=='%s')].status".formatted(trainingId), hasItem("PENDING")));
        }

        @Test
        @DisplayName("Assigning to several athletes fans out one received entry each, not to others")
        void assign_givenSeveralAthletes_eachReceivesOnlyOnce() throws Exception {
            String groupId = addToCoachRoster(coachToken, athleteToken, "Squad");
            addToCoachRoster(coachToken, athlete2Token, "Squad 2");
            String trainingId = createTraining(coachToken, "VO2 5x4");

            assign(coachToken, trainingId, List.of(ATHLETE, ATHLETE_2), LocalDate.now().plusDays(1), groupId, null)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$", hasSize(2)));
            // Re-assigning on another day schedules again but does not duplicate the received entry.
            assign(coachToken, trainingId, List.of(ATHLETE), LocalDate.now().plusDays(8), groupId, null)
                    .andExpect(status().isOk());

            receivedEntries(athleteToken).andExpect(jsonPath("$", hasSize(1)));
            receivedEntries(athlete2Token).andExpect(jsonPath("$", hasSize(1)));
            receivedEntries(outsiderToken).andExpect(jsonPath("$", hasSize(0)));
            getTraining(outsiderToken, trainingId).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("A coach cannot assign to an athlete outside their roster")
        void assign_givenAthleteNotOnRoster_rejectedAndNothingReceived() throws Exception {
            addToCoachRoster(coachToken, athleteToken, "Roster");
            String trainingId = createTraining(coachToken, "Not for you");

            assign(coachToken, trainingId, List.of(OUTSIDER), LocalDate.now().plusDays(1), null, null)
                    .andExpect(status().isBadRequest());

            receivedEntries(outsiderToken).andExpect(jsonPath("$", hasSize(0)));
            getTraining(outsiderToken, trainingId).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("Another coach cannot assign to someone else's athlete")
        void assign_givenRivalCoach_rejected() throws Exception {
            addToCoachRoster(coachToken, athleteToken, "Mine");
            String rivalTraining = createTraining(rivalCoachToken, "Poaching attempt");

            assign(rivalCoachToken, rivalTraining, List.of(ATHLETE), LocalDate.now().plusDays(1), null, null)
                    .andExpect(status().isBadRequest());

            receivedEntries(athleteToken).andExpect(jsonPath("$", hasSize(0)));
        }

        @Test
        @DisplayName("An athlete cannot use the coach assignment endpoint")
        void assign_givenAthleteRole_forbidden() throws Exception {
            String trainingId = createTraining(athleteToken, "Self made");

            assign(athleteToken, trainingId, List.of(ATHLETE_2), LocalDate.now().plusDays(1), null, null)
                    .andExpect(status().isForbidden());

            receivedEntries(athlete2Token).andExpect(jsonPath("$", hasSize(0)));
        }

        @Test
        @DisplayName("A coach cannot hand out a training they cannot read themselves")
        void assign_givenTrainingCoachCannotRead_forbiddenAndNotLeaked() throws Exception {
            addToCoachRoster(coachToken, athleteToken, "Roster");
            String foreignTraining = createTraining(rivalCoachToken, "Rival secret");

            assign(coachToken, foreignTraining, List.of(ATHLETE), LocalDate.now().plusDays(1), null, null)
                    .andExpect(status().isForbidden());

            receivedEntries(athleteToken).andExpect(jsonPath("$", hasSize(0)));
            getTraining(athleteToken, foreignTraining).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("A received training is read-only for the athlete; duplicating gives a private copy")
        void received_givenAthlete_cannotMutateButCanDuplicate() throws Exception {
            String groupId = addToCoachRoster(coachToken, athleteToken, "Roster");
            String trainingId = createTraining(coachToken, "Coach original");
            assign(coachToken, trainingId, List.of(ATHLETE), LocalDate.now().plusDays(1), groupId, null)
                    .andExpect(status().isOk());

            mockMvc.perform(put("/api/trainings/" + trainingId)
                            .header("Authorization", bearer(athleteToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"title\": \"Hijacked\"}"))
                    .andExpect(status().isForbidden());
            mockMvc.perform(post("/api/trainings/" + trainingId + "/favorite")
                            .header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isForbidden());
            mockMvc.perform(put("/api/trainings/" + trainingId + "/tags")
                            .header("Authorization", bearer(athleteToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"tags\": [\"mine\"]}"))
                    .andExpect(status().isForbidden());
            mockMvc.perform(delete("/api/trainings/" + trainingId)
                            .header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isForbidden());

            String copyId = idOf(mockMvc.perform(post("/api/trainings/" + trainingId + "/duplicate")
                            .header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.createdBy").value(ATHLETE))
                    .andExpect(jsonPath("$.title").value("Coach original (copy)"))
                    .andReturn());

            // Original untouched, copy is the athlete's own and private.
            getTraining(coachToken, trainingId).andExpect(jsonPath("$.title").value("Coach original"));
            getTraining(athlete2Token, copyId).andExpect(status().isForbidden());
            mockMvc.perform(get("/api/trainings").header("Authorization", bearer(athleteToken)))
                    .andExpect(jsonPath("$[*].id", hasItem(copyId)))
                    .andExpect(jsonPath("$[*].id", not(hasItem(trainingId))));
        }

        @Test
        @DisplayName("An athlete can put a received training on their own calendar")
        void selfSchedule_givenReceivedTraining_allowed_givenForeignTraining_forbidden() throws Exception {
            String groupId = addToCoachRoster(coachToken, athleteToken, "Roster");
            String received = createTraining(coachToken, "Received");
            assign(coachToken, received, List.of(ATHLETE), LocalDate.now().plusDays(1), groupId, null)
                    .andExpect(status().isOk());
            String foreign = createTraining(rivalCoachToken, "Foreign");

            selfSchedule(athleteToken, received, LocalDate.now().plusDays(5)).andExpect(status().isCreated());
            selfSchedule(athleteToken, foreign, LocalDate.now().plusDays(5)).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("The coach reads and edits the athlete's own trainings, until the athlete leaves the roster")
        void coachAccess_givenRosterAthlete_readWrite_revokedOnRemoval() throws Exception {
            addToCoachRoster(coachToken, athleteToken, "Roster");
            String athleteTraining = createTraining(athleteToken, "Athlete own");

            getTraining(coachToken, athleteTraining).andExpect(status().isOk());
            mockMvc.perform(put("/api/trainings/" + athleteTraining)
                            .header("Authorization", bearer(coachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"description\": \"Coach note\"}"))
                    .andExpect(status().isOk());
            getTraining(rivalCoachToken, athleteTraining).andExpect(status().isForbidden());

            mockMvc.perform(delete("/api/coach/athletes/" + ATHLETE)
                            .header("Authorization", bearer(coachToken)))
                    .andExpect(status().isNoContent());

            getTraining(coachToken, athleteTraining).andExpect(status().isForbidden());
            mockMvc.perform(put("/api/trainings/" + athleteTraining)
                            .header("Authorization", bearer(coachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"description\": \"Too late\"}"))
                    .andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("After leaving the roster the athlete keeps what was received but gets nothing new")
        void rosterRemoval_givenReceivedTraining_keptButNoNewAssignments() throws Exception {
            String groupId = addToCoachRoster(coachToken, athleteToken, "Roster");
            String before = createTraining(coachToken, "Before removal");
            assign(coachToken, before, List.of(ATHLETE), LocalDate.now().plusDays(1), groupId, null)
                    .andExpect(status().isOk());

            mockMvc.perform(delete("/api/coach/athletes/" + ATHLETE)
                            .header("Authorization", bearer(coachToken)))
                    .andExpect(status().isNoContent());

            String after = createTraining(coachToken, "After removal");
            assign(coachToken, after, List.of(ATHLETE), LocalDate.now().plusDays(2), groupId, null)
                    .andExpect(status().isBadRequest());

            receivedEntries(athleteToken)
                    .andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].trainingId").value(before));
            getTraining(athleteToken, before).andExpect(status().isOk());
            getTraining(athleteToken, after).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("Unassigning removes the calendar entry for the athlete")
        void unassign_givenScheduledWorkout_removedFromAthleteCalendar() throws Exception {
            String groupId = addToCoachRoster(coachToken, athleteToken, "Roster");
            String trainingId = createTraining(coachToken, "To cancel");
            LocalDate date = LocalDate.now().plusDays(3);
            JsonNode assignments = json(assign(coachToken, trainingId, List.of(ATHLETE), date, groupId, null)
                    .andExpect(status().isOk()).andReturn());
            String scheduledId = assignments.get(0).get("id").asText();

            // An outsider cannot cancel someone else's assignment.
            mockMvc.perform(delete("/api/coach/assign/" + scheduledId)
                            .header("Authorization", bearer(rivalCoachToken)))
                    .andExpect(status().isForbidden());

            mockMvc.perform(delete("/api/coach/assign/" + scheduledId)
                            .header("Authorization", bearer(coachToken)))
                    .andExpect(status().isNoContent());

            mockMvc.perform(get("/api/schedule")
                            .header("Authorization", bearer(athleteToken))
                            .param("start", date.toString())
                            .param("end", date.toString()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[?(@.trainingId=='%s')]".formatted(trainingId), hasSize(0)));
        }

        @Test
        @DisplayName("Activating a plan for an athlete shares every plan workout with PLAN origin")
        void planActivation_givenCoachedAthlete_receivesPlanTrainings() throws Exception {
            addToCoachRoster(coachToken, athleteToken, "Roster");
            String day1 = createTraining(coachToken, "Plan day 1");
            String day2 = createTraining(coachToken, "Plan day 2");
            String planId = createPlan(coachToken, "Base block", day1, day2);

            mockMvc.perform(post("/api/plans/" + planId + "/activate")
                            .header("Authorization", bearer(coachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"startDate": "%s", "athleteIds": ["%s"]}
                                    """.formatted(nextMonday(), ATHLETE)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("ACTIVE"));

            receivedEntries(athleteToken)
                    .andExpect(jsonPath("$", hasSize(2)))
                    .andExpect(jsonPath("$[*].origin", not(hasItem("COACH_GROUP"))))
                    .andExpect(jsonPath("$[?(@.trainingId=='%s')].origin".formatted(day1), hasItem("PLAN")))
                    .andExpect(jsonPath("$[?(@.trainingId=='%s')].originName".formatted(day2), hasItem("Base block")));
            getTraining(athleteToken, day1).andExpect(status().isOk());
            getTraining(athleteToken, day2).andExpect(status().isOk());
            getTraining(athlete2Token, day1).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("A plan cannot be activated for an athlete the coach does not coach")
        void planActivation_givenUncoachedAthlete_forbidden() throws Exception {
            String trainingId = createTraining(coachToken, "Plan workout");
            String planId = createPlan(coachToken, "Unsolicited plan", trainingId, trainingId);

            mockMvc.perform(post("/api/plans/" + planId + "/activate")
                            .header("Authorization", bearer(coachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"startDate": "%s", "athleteIds": ["%s"]}
                                    """.formatted(nextMonday(), OUTSIDER)))
                    .andExpect(status().isForbidden());

            receivedEntries(outsiderToken).andExpect(jsonPath("$", hasSize(0)));
            getTraining(outsiderToken, trainingId).andExpect(status().isForbidden());
        }
    }

    // ═════════════════════════════════════════════════════════════════════════════════════
    // Club → members
    // ═════════════════════════════════════════════════════════════════════════════════════

    @Nested
    @DisplayName("Club → members")
    class ClubSharing {

        @Test
        @DisplayName("A training shared with a club is discoverable and readable by active members only")
        void sharedWithClub_givenActiveMember_discoverAndRead_givenOutsider_denied() throws Exception {
            String clubId = createClub(coachToken, "Velo Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            String trainingId = createTraining(coachToken, "Club tempo", List.of(clubId));

            mockMvc.perform(get("/api/trainings/club-trainings").header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[*].id", hasItem(trainingId)));
            mockMvc.perform(get("/api/trainings/club-trainings/summary").header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[*].id", hasItem(trainingId)));
            getTraining(athleteToken, trainingId).andExpect(status().isOk());

            mockMvc.perform(get("/api/trainings/club-trainings").header("Authorization", bearer(outsiderToken)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$", hasSize(0)));
            getTraining(outsiderToken, trainingId).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("A pending member of a private club sees nothing until approved")
        void sharedWithPrivateClub_givenPendingMember_deniedUntilApproved() throws Exception {
            String clubId = createClub(coachToken, "Private Club", "PRIVATE");
            String membershipId = idOf(mockMvc.perform(post("/api/clubs/" + clubId + "/join")
                            .header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("PENDING"))
                    .andReturn());
            String trainingId = createTraining(coachToken, "Members only", List.of(clubId));

            getTraining(athleteToken, trainingId).andExpect(status().isForbidden());
            mockMvc.perform(get("/api/trainings/club-trainings").header("Authorization", bearer(athleteToken)))
                    .andExpect(jsonPath("$", hasSize(0)));
            assign(coachToken, trainingId, List.of(ATHLETE), LocalDate.now().plusDays(1), null, clubId)
                    .andExpect(status().isBadRequest());

            mockMvc.perform(post("/api/clubs/" + clubId + "/members/" + membershipId + "/approve")
                            .header("Authorization", bearer(coachToken)))
                    .andExpect(status().isOk());

            getTraining(athleteToken, trainingId).andExpect(status().isOk());
            mockMvc.perform(get("/api/trainings/club-trainings").header("Authorization", bearer(athleteToken)))
                    .andExpect(jsonPath("$[*].id", hasItem(trainingId)));
        }

        @Test
        @DisplayName("Leaving the club revokes access to club-shared trainings")
        void sharedWithClub_givenMemberLeaves_accessRevoked() throws Exception {
            String clubId = createClub(coachToken, "Leavers Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            String trainingId = createTraining(coachToken, "Club only", List.of(clubId));
            getTraining(athleteToken, trainingId).andExpect(status().isOk());

            mockMvc.perform(delete("/api/clubs/" + clubId + "/leave").header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isNoContent());

            getTraining(athleteToken, trainingId).andExpect(status().isForbidden());
            mockMvc.perform(get("/api/trainings/club-trainings").header("Authorization", bearer(athleteToken)))
                    .andExpect(jsonPath("$", hasSize(0)));
        }

        @Test
        @DisplayName("Club members can read a club training but never modify or delete it")
        void sharedWithClub_givenMember_readOnly() throws Exception {
            String clubId = createClub(coachToken, "RO Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            String trainingId = createTraining(coachToken, "Read only", List.of(clubId));

            mockMvc.perform(put("/api/trainings/" + trainingId)
                            .header("Authorization", bearer(athleteToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"title\": \"Defaced\"}"))
                    .andExpect(status().isForbidden());
            mockMvc.perform(delete("/api/trainings/" + trainingId).header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isForbidden());
            getTraining(coachToken, trainingId).andExpect(jsonPath("$.title").value("Read only"));
        }

        @Test
        @DisplayName("Nobody can publish a training into a club they are not an active member of")
        void shareTarget_givenClubCallerIsNotMemberOf_forbidden() throws Exception {
            String clubId = createClub(coachToken, "Closed Club", "PUBLIC");

            mockMvc.perform(post("/api/trainings")
                            .header("Authorization", bearer(outsiderToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(trainingJson("Spam", List.of(clubId))))
                    .andExpect(status().isForbidden());

            String own = createTraining(outsiderToken, "Spam later");
            mockMvc.perform(put("/api/trainings/" + own)
                            .header("Authorization", bearer(outsiderToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"clubIds\": [\"%s\"]}".formatted(clubId)))
                    .andExpect(status().isForbidden());

            joinClub(athleteToken, clubId);
            mockMvc.perform(get("/api/trainings/club-trainings").header("Authorization", bearer(athleteToken)))
                    .andExpect(jsonPath("$", hasSize(0)));
        }

        @Test
        @DisplayName("A member may share their own training with their club, then everyone in it can read it")
        void shareTarget_givenMemberSharesOwnTraining_visibleToOtherMembers() throws Exception {
            String clubId = createClub(coachToken, "Sharing Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            joinClub(athlete2Token, clubId);
            String trainingId = createTraining(athleteToken, "My favourite loop");
            getTraining(athlete2Token, trainingId).andExpect(status().isForbidden());

            mockMvc.perform(put("/api/trainings/" + trainingId)
                            .header("Authorization", bearer(athleteToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"clubIds\": [\"%s\"]}".formatted(clubId)))
                    .andExpect(status().isOk());

            getTraining(athlete2Token, trainingId).andExpect(status().isOk());
            getTraining(outsiderToken, trainingId).andExpect(status().isForbidden());

            // Un-sharing takes it away again.
            mockMvc.perform(put("/api/trainings/" + trainingId)
                            .header("Authorization", bearer(athleteToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"clubIds\": []}"))
                    .andExpect(status().isOk());
            getTraining(athlete2Token, trainingId).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("A club coach assigns to active members with CLUB origin; plain members cannot")
        void clubAssign_givenClubCoach_membersReceive_givenPlainMember_forbidden() throws Exception {
            String clubId = createClub(coachToken, "Assign Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            joinClub(athlete2Token, clubId);
            String trainingId = createTraining(coachToken, "Club intervals");

            assign(coachToken, trainingId, List.of(ATHLETE), LocalDate.now().plusDays(1), null, clubId)
                    .andExpect(status().isOk());

            receivedEntries(athleteToken)
                    .andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].origin").value("CLUB"))
                    .andExpect(jsonPath("$[0].originName").value("Assign Club"));
            getTraining(athleteToken, trainingId).andExpect(status().isOk());
            // Club assignment targets specific athletes; the training is not published club-wide.
            receivedEntries(athlete2Token).andExpect(jsonPath("$", hasSize(0)));
            getTraining(athlete2Token, trainingId).andExpect(status().isForbidden());

            String memberTraining = createTraining(athleteToken, "Member attempt");
            assign(athleteToken, memberTraining, List.of(ATHLETE_2), LocalDate.now().plusDays(1), null, clubId)
                    .andExpect(status().isForbidden());
            receivedEntries(athlete2Token).andExpect(jsonPath("$", hasSize(0)));
        }

        @Test
        @DisplayName("A member promoted to club COACH can assign club trainings")
        void clubAssign_givenPromotedCoach_allowed() throws Exception {
            String clubId = createClub(coachToken, "Promo Club", "PUBLIC");
            String rivalMembership = joinClub(rivalCoachToken, clubId);
            joinClub(athleteToken, clubId);
            String trainingId = createTraining(rivalCoachToken, "Assistant coach workout");

            assign(rivalCoachToken, trainingId, List.of(ATHLETE), LocalDate.now().plusDays(1), null, clubId)
                    .andExpect(status().isForbidden());

            mockMvc.perform(put("/api/clubs/" + clubId + "/members/" + rivalMembership + "/role")
                            .header("Authorization", bearer(coachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"role\": \"COACH\"}"))
                    .andExpect(status().isOk());

            assign(rivalCoachToken, trainingId, List.of(ATHLETE), LocalDate.now().plusDays(1), null, clubId)
                    .andExpect(status().isOk());
            receivedEntries(athleteToken).andExpect(jsonPath("$[0].trainingId").value(trainingId));
        }

        @Test
        @DisplayName("A club coach cannot assign to a user who is not an active member")
        void clubAssign_givenNonMember_rejected() throws Exception {
            String clubId = createClub(coachToken, "Strict Club", "PUBLIC");
            String trainingId = createTraining(coachToken, "Members only");

            assign(coachToken, trainingId, List.of(OUTSIDER), LocalDate.now().plusDays(1), null, clubId)
                    .andExpect(status().isBadRequest());

            receivedEntries(outsiderToken).andExpect(jsonPath("$", hasSize(0)));
        }
    }

    // ═════════════════════════════════════════════════════════════════════════════════════
    // Club sessions
    // ═════════════════════════════════════════════════════════════════════════════════════

    @Nested
    @DisplayName("Club session linked trainings")
    class ClubSessionSharing {

        @Test
        @DisplayName("Linking a training to a session shares it with the club; participants receive it")
        void linkClubLevel_givenParticipant_receives_givenOtherMember_canReadButNotReceived() throws Exception {
            String clubId = createClub(coachToken, "Session Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            joinClub(athlete2Token, clubId);
            String trainingId = createTraining(coachToken, "Tuesday ride");
            String sessionId = createSession(coachToken, clubId, "Tuesday", null, null);

            linkTraining(coachToken, clubId, sessionId, trainingId, null).andExpect(status().isOk());
            joinSession(athleteToken, clubId, sessionId);

            receivedEntries(athleteToken)
                    .andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].trainingId").value(trainingId))
                    .andExpect(jsonPath("$[0].origin").value("CLUB_SESSION"))
                    .andExpect(jsonPath("$[0].originName").value("Session Club"));
            getTraining(athleteToken, trainingId).andExpect(status().isOk())
                    .andExpect(jsonPath("$.clubIds", hasItem(clubId)));

            // Non-participant member: can open it from the session (shared with the club), but it is
            // not in their received list.
            getTraining(athlete2Token, trainingId).andExpect(status().isOk());
            receivedEntries(athlete2Token).andExpect(jsonPath("$", hasSize(0)));

            getTraining(outsiderToken, trainingId).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("The calendar of a member shows the training linked to the session")
        void linkClubLevel_givenMemberCalendar_showsLinkedTraining() throws Exception {
            String clubId = createClub(coachToken, "Calendar Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            String trainingId = createTraining(coachToken, "Calendar workout");
            String sessionId = createSession(coachToken, clubId, "Group ride", null, null);
            linkTraining(coachToken, clubId, sessionId, trainingId, null).andExpect(status().isOk());

            LocalDate day = LocalDate.now().plusDays(1);
            mockMvc.perform(get("/api/schedule/club-sessions")
                            .header("Authorization", bearer(athleteToken))
                            .param("start", day.minusDays(1).toString())
                            .param("end", day.plusDays(1).toString()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[?(@.id=='%s')].linkedTrainingId".formatted(sessionId), hasItem(trainingId)));
        }

        @Test
        @DisplayName("Per-group linked trainings: each participant receives the one of their club group")
        void linkPerGroup_givenParticipantsInDifferentGroups_eachReceivesTheirGroupTraining() throws Exception {
            String clubId = createClub(coachToken, "Group Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            joinClub(athlete2Token, clubId);
            String fastGroup = createClubGroup(coachToken, clubId, "Fast");
            String slowGroup = createClubGroup(coachToken, clubId, "Slow");
            addToClubGroup(coachToken, clubId, fastGroup, ATHLETE);
            addToClubGroup(coachToken, clubId, slowGroup, ATHLETE_2);

            String fastTraining = createTraining(coachToken, "Fast group workout");
            String slowTraining = createTraining(coachToken, "Slow group workout");
            String sessionId = createSession(coachToken, clubId, "Saturday", null, null);
            linkTraining(coachToken, clubId, sessionId, fastTraining, fastGroup).andExpect(status().isOk());
            linkTraining(coachToken, clubId, sessionId, slowTraining, slowGroup).andExpect(status().isOk());

            joinSession(athleteToken, clubId, sessionId);
            joinSession(athlete2Token, clubId, sessionId);

            receivedEntries(athleteToken)
                    .andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].trainingId").value(fastTraining))
                    .andExpect(jsonPath("$[0].origin").value("CLUB_SESSION"));
            receivedEntries(athlete2Token)
                    .andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].trainingId").value(slowTraining));
            getTraining(athleteToken, fastTraining).andExpect(status().isOk());
            getTraining(athlete2Token, slowTraining).andExpect(status().isOk());
        }

        @Test
        @DisplayName("Leaving the session or cancelling it removes the received entry")
        void sessionLifecycle_givenLeaveOrCancel_receivedEntryRemoved() throws Exception {
            String clubId = createClub(coachToken, "Lifecycle Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            joinClub(athlete2Token, clubId);
            String trainingId = createTraining(coachToken, "Lifecycle workout");
            String sessionId = createSession(coachToken, clubId, "Lifecycle", null, null);
            linkTraining(coachToken, clubId, sessionId, trainingId, null).andExpect(status().isOk());
            joinSession(athleteToken, clubId, sessionId);
            joinSession(athlete2Token, clubId, sessionId);
            receivedEntries(athleteToken).andExpect(jsonPath("$", hasSize(1)));

            mockMvc.perform(delete("/api/clubs/" + clubId + "/sessions/" + sessionId + "/join")
                            .header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isOk());
            receivedEntries(athleteToken).andExpect(jsonPath("$", hasSize(0)));

            mockMvc.perform(put("/api/clubs/" + clubId + "/sessions/" + sessionId + "/cancel")
                            .header("Authorization", bearer(coachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"reason\": \"Rain\"}"))
                    .andExpect(status().isOk());
            receivedEntries(athlete2Token).andExpect(jsonPath("$", hasSize(0)));
        }

        @Test
        @DisplayName("Unlinking the training removes it from participants' received list")
        void unlink_givenParticipant_receivedEntryRemoved() throws Exception {
            String clubId = createClub(coachToken, "Unlink Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            String trainingId = createTraining(coachToken, "Unlinked workout");
            String sessionId = createSession(coachToken, clubId, "Unlink", null, null);
            linkTraining(coachToken, clubId, sessionId, trainingId, null).andExpect(status().isOk());
            joinSession(athleteToken, clubId, sessionId);
            receivedEntries(athleteToken).andExpect(jsonPath("$", hasSize(1)));

            mockMvc.perform(put("/api/clubs/" + clubId + "/sessions/" + sessionId + "/unlink-training")
                            .header("Authorization", bearer(coachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{}"))
                    .andExpect(status().isOk());

            receivedEntries(athleteToken).andExpect(jsonPath("$", hasSize(0)));
        }

        @Test
        @DisplayName("A participant who leaves the club loses the session training")
        void sessionParticipant_givenLeavesClub_loses_access() throws Exception {
            String clubId = createClub(coachToken, "Exit Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            String trainingId = createTraining(coachToken, "Exit workout");
            String sessionId = createSession(coachToken, clubId, "Exit", null, null);
            linkTraining(coachToken, clubId, sessionId, trainingId, null).andExpect(status().isOk());
            joinSession(athleteToken, clubId, sessionId);
            getTraining(athleteToken, trainingId).andExpect(status().isOk());

            mockMvc.perform(delete("/api/clubs/" + clubId + "/leave").header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isNoContent());

            receivedEntries(athleteToken).andExpect(jsonPath("$", hasSize(0)));
            getTraining(athleteToken, trainingId).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("Only club admins/coaches may link, and only trainings they may share")
        void link_givenPlainMemberOrForeignTraining_forbidden() throws Exception {
            String clubId = createClub(coachToken, "Guarded Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            String sessionId = createSession(coachToken, clubId, "Guarded", null, null);

            String memberTraining = createTraining(athleteToken, "Member pick");
            linkTraining(athleteToken, clubId, sessionId, memberTraining, null).andExpect(status().isForbidden());

            // The coach received a training from someone else (read-only): linking would publish it
            // to the whole club, which requires write access.
            String foreignTraining = createTraining(rivalCoachToken, "Not yours to share");
            linkTraining(coachToken, clubId, sessionId, foreignTraining, null).andExpect(status().isForbidden());
            getTraining(athleteToken, foreignTraining).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("Creating a session with a linked training shares it like linking does")
        void createSessionWithTraining_givenMember_canReadBeforeJoining() throws Exception {
            String clubId = createClub(coachToken, "Inline Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            String trainingId = createTraining(coachToken, "Inline workout");

            String sessionId = createSession(coachToken, clubId, "Inline", trainingId, null);

            mockMvc.perform(get("/api/clubs/" + clubId + "/sessions").header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[?(@.id=='%s')].linkedTrainingId".formatted(sessionId), hasItem(trainingId)));
            // A member browsing the session must be able to open its workout before joining.
            getTraining(athleteToken, trainingId).andExpect(status().isOk());

            joinSession(athleteToken, clubId, sessionId);
            receivedEntries(athleteToken).andExpect(jsonPath("$[0].trainingId").value(trainingId));
        }

        @Test
        @DisplayName("A session cannot be used to pass on a training the creator may not share")
        void createSessionWithTraining_givenReadOnlyTraining_forbidden() throws Exception {
            // The club coach was assigned a workout by their own coach: they can read it, not share it.
            String clubId = createClub(rivalCoachToken, "Relay Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            String groupId = addToCoachRoster(coachToken, rivalCoachToken, "Coaches");
            String privateWorkout = createTraining(coachToken, "Personal prescription");
            assign(coachToken, privateWorkout, List.of(RIVAL_COACH), LocalDate.now().plusDays(1), groupId, null)
                    .andExpect(status().isOk());
            getTraining(rivalCoachToken, privateWorkout).andExpect(status().isOk());

            mockMvc.perform(post("/api/clubs/" + clubId + "/sessions")
                            .header("Authorization", bearer(rivalCoachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(sessionJson("Relay", privateWorkout, null)))
                    .andExpect(status().isForbidden());

            getTraining(athleteToken, privateWorkout).andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("A member outside a session's club group cannot join it and does not receive its training")
        void groupRestrictedSession_givenNonGroupMember_cannotJoin() throws Exception {
            String clubId = createClub(coachToken, "Restricted Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            joinClub(athlete2Token, clubId);
            String eliteGroup = createClubGroup(coachToken, clubId, "Elite");
            addToClubGroup(coachToken, clubId, eliteGroup, ATHLETE);
            String trainingId = createTraining(coachToken, "Elite only");
            String sessionId = createSession(coachToken, clubId, "Elite session", null, eliteGroup);
            linkTraining(coachToken, clubId, sessionId, trainingId, eliteGroup).andExpect(status().isOk());

            joinSession(athleteToken, clubId, sessionId);
            mockMvc.perform(post("/api/clubs/" + clubId + "/sessions/" + sessionId + "/join")
                            .header("Authorization", bearer(athlete2Token)))
                    .andExpect(status().isBadRequest());

            receivedEntries(athleteToken).andExpect(jsonPath("$[0].trainingId").value(trainingId));
            receivedEntries(athlete2Token).andExpect(jsonPath("$", hasSize(0)));
        }
    }

    // ═════════════════════════════════════════════════════════════════════════════════════
    // Personal trainings
    // ═════════════════════════════════════════════════════════════════════════════════════

    @Nested
    @DisplayName("Personal trainings")
    class PersonalTrainings {

        @Test
        @DisplayName("A personal training is private: no one else can list, read, duplicate or schedule it")
        void privateTraining_givenOtherUsers_invisible() throws Exception {
            String clubId = createClub(coachToken, "Shared Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            joinClub(athlete2Token, clubId);
            String trainingId = createTraining(athleteToken, "Secret sauce");

            getTraining(athlete2Token, trainingId).andExpect(status().isForbidden());
            getTraining(outsiderToken, trainingId).andExpect(status().isForbidden());
            mockMvc.perform(post("/api/trainings/" + trainingId + "/duplicate")
                            .header("Authorization", bearer(athlete2Token)))
                    .andExpect(status().isForbidden());
            selfSchedule(athlete2Token, trainingId, LocalDate.now().plusDays(1)).andExpect(status().isForbidden());

            for (String token : List.of(athlete2Token, outsiderToken)) {
                mockMvc.perform(get("/api/trainings").header("Authorization", bearer(token)))
                        .andExpect(jsonPath("$[*].id", not(hasItem(trainingId))));
                mockMvc.perform(get("/api/trainings/club-trainings").header("Authorization", bearer(token)))
                        .andExpect(jsonPath("$[*].id", not(hasItem(trainingId))));
                receivedEntries(token).andExpect(jsonPath("$", hasSize(0)));
            }
        }

        @Test
        @DisplayName("A personal training cannot be pushed into another coach's group")
        void shareTarget_givenCoachGroupCallerDoesNotOwn_forbidden() throws Exception {
            String rivalGroup = addToCoachRoster(rivalCoachToken, athlete2Token, "Rival group");

            mockMvc.perform(post("/api/trainings")
                            .header("Authorization", bearer(coachToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"title": "Intruder", "sportType": "CYCLING", "trainingType": "ENDURANCE",
                                     "groupIds": ["%s"], "blocks": []}
                                    """.formatted(rivalGroup)))
                    .andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("A client-supplied id on create never overwrites someone else's training")
        void create_givenExistingForeignId_createsNewDocument() throws Exception {
            String victim = createTraining(athleteToken, "Victim");

            String created = idOf(mockMvc.perform(post("/api/trainings")
                            .header("Authorization", bearer(outsiderToken))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"id": "%s", "title": "Overwrite", "sportType": "CYCLING", "blocks": []}
                                    """.formatted(victim)))
                    .andExpect(status().isCreated())
                    .andReturn());

            assertThat(created).isNotEqualTo(victim);
            getTraining(athleteToken, victim).andExpect(jsonPath("$.title").value("Victim"));
        }

        @Test
        @DisplayName("A duplicated club training is detached from the club")
        void duplicate_givenClubTraining_copyIsPrivate() throws Exception {
            String clubId = createClub(coachToken, "Dup Club", "PUBLIC");
            joinClub(athleteToken, clubId);
            joinClub(athlete2Token, clubId);
            String trainingId = createTraining(coachToken, "Club base", List.of(clubId));

            String copyId = idOf(mockMvc.perform(post("/api/trainings/" + trainingId + "/duplicate")
                            .header("Authorization", bearer(athleteToken)))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.clubIds", hasSize(0)))
                    .andReturn());

            getTraining(athlete2Token, copyId).andExpect(status().isForbidden());
        }
    }

    // ═════════════════════════════════════════════════════════════════════════════════════
    // Helpers
    // ═════════════════════════════════════════════════════════════════════════════════════

    private ResultActions getTraining(String token, String trainingId) throws Exception {
        return mockMvc.perform(get("/api/trainings/" + trainingId).header("Authorization", bearer(token)));
    }

    private ResultActions receivedEntries(String token) throws Exception {
        return mockMvc.perform(get("/api/trainings/received").header("Authorization", bearer(token)))
                .andExpect(status().isOk());
    }

    private String createTraining(String token, String title) throws Exception {
        return createTraining(token, title, List.of());
    }

    private String createTraining(String token, String title, List<String> clubIds) throws Exception {
        return idOf(mockMvc.perform(post("/api/trainings")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(trainingJson(title, clubIds)))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private static String trainingJson(String title, List<String> clubIds) throws Exception {
        return """
                {
                    "title": "%s",
                    "sportType": "CYCLING",
                    "trainingType": "ENDURANCE",
                    "clubIds": %s,
                    "blocks": [{"type": "STEADY", "durationSeconds": 1800, "label": "Main", "powerTargetPercent": 70}]
                }
                """.formatted(title, objectMapper.writeValueAsString(clubIds));
    }

    private ResultActions assign(String token, String trainingId, List<String> athleteIds, LocalDate date,
                                 String groupId, String clubId) throws Exception {
        var body = objectMapper.createObjectNode();
        body.put("trainingId", trainingId);
        body.putPOJO("athleteIds", new ArrayList<>(athleteIds));
        body.put("scheduledDate", date.toString());
        if (groupId != null) body.put("groupId", groupId);
        if (clubId != null) body.put("clubId", clubId);
        return mockMvc.perform(post("/api/coach/assign")
                .header("Authorization", bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private ResultActions selfSchedule(String token, String trainingId, LocalDate date) throws Exception {
        return mockMvc.perform(post("/api/schedule")
                .header("Authorization", bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"trainingId": "%s", "scheduledDate": "%s"}
                        """.formatted(trainingId, date)));
    }

    /** Creates a personal coach group and puts the athlete in it via an invite code. Returns the group id. */
    private String addToCoachRoster(String coachTok, String athleteTok, String groupName) throws Exception {
        String groupId = idOf(mockMvc.perform(post("/api/groups")
                        .header("Authorization", bearer(coachTok))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"%s\", \"maxAthletes\": 50}".formatted(groupName)))
                .andExpect(status().is2xxSuccessful())
                .andReturn());
        String code = json(mockMvc.perform(post("/api/coach/invite-codes")
                        .header("Authorization", bearer(coachTok))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"groups\": [\"%s\"], \"maxUses\": 10}".formatted(groupId)))
                .andExpect(status().is2xxSuccessful())
                .andReturn()).get("code").asText();
        mockMvc.perform(post("/api/coach/redeem-invite")
                        .header("Authorization", bearer(athleteTok))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\": \"%s\"}".formatted(code)))
                .andExpect(status().isOk());
        return groupId;
    }

    private String createClub(String token, String name, String visibility) throws Exception {
        return idOf(mockMvc.perform(post("/api/clubs")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "%s", "description": "d", "location": "Brussels", "visibility": "%s"}
                                """.formatted(name, visibility)))
                .andExpect(status().isOk())
                .andReturn());
    }

    /** Joins a club and returns the membership id. */
    private String joinClub(String token, String clubId) throws Exception {
        return idOf(mockMvc.perform(post("/api/clubs/" + clubId + "/join").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andReturn());
    }

    private String createClubGroup(String token, String clubId, String name) throws Exception {
        return idOf(mockMvc.perform(post("/api/clubs/" + clubId + "/groups")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"%s\"}".formatted(name)))
                .andExpect(status().isOk())
                .andReturn());
    }

    private void addToClubGroup(String token, String clubId, String groupId, String userId) throws Exception {
        mockMvc.perform(post("/api/clubs/" + clubId + "/groups/" + groupId + "/members/" + userId)
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk());
    }

    private String createSession(String token, String clubId, String title, String linkedTrainingId,
                                 String clubGroupId) throws Exception {
        return idOf(mockMvc.perform(post("/api/clubs/" + clubId + "/sessions")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(sessionJson(title, linkedTrainingId, clubGroupId)))
                .andExpect(status().isOk())
                .andReturn());
    }

    private static String sessionJson(String title, String linkedTrainingId, String clubGroupId) throws Exception {
        var body = objectMapper.createObjectNode();
        body.put("title", title);
        body.put("sport", "CYCLING");
        body.put("scheduledAt", LocalDateTime.now().plusDays(1).withHour(18).withMinute(0).withSecond(0).withNano(0).toString());
        body.put("maxParticipants", 20);
        if (linkedTrainingId != null) body.put("linkedTrainingId", linkedTrainingId);
        if (clubGroupId != null) body.put("clubGroupId", clubGroupId);
        return objectMapper.writeValueAsString(body);
    }

    private ResultActions linkTraining(String token, String clubId, String sessionId, String trainingId,
                                       String clubGroupId) throws Exception {
        var body = objectMapper.createObjectNode();
        body.put("trainingId", trainingId);
        if (clubGroupId != null) body.put("clubGroupId", clubGroupId);
        return mockMvc.perform(put("/api/clubs/" + clubId + "/sessions/" + sessionId + "/link-training")
                .header("Authorization", bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private void joinSession(String token, String clubId, String sessionId) throws Exception {
        mockMvc.perform(post("/api/clubs/" + clubId + "/sessions/" + sessionId + "/join")
                        .header("Authorization", bearer(token)))
                .andExpect(status().isOk());
    }

    private String createPlan(String token, String title, String mondayTraining, String wednesdayTraining)
            throws Exception {
        return idOf(mockMvc.perform(post("/api/plans")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                    "title": "%s",
                                    "sportType": "CYCLING",
                                    "durationWeeks": 1,
                                    "weeks": [{"weekNumber": 1, "label": "W1", "days": [
                                        {"dayOfWeek": "MONDAY", "trainingIds": ["%s"], "scheduledWorkoutIds": []},
                                        {"dayOfWeek": "WEDNESDAY", "trainingIds": ["%s"], "scheduledWorkoutIds": []}
                                    ]}]
                                }
                                """.formatted(title, mondayTraining, wednesdayTraining)))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private static LocalDate nextMonday() {
        LocalDate d = LocalDate.now().plusDays(1);
        while (d.getDayOfWeek() != java.time.DayOfWeek.MONDAY) d = d.plusDays(1);
        return d;
    }

    private static JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private static String idOf(MvcResult result) throws Exception {
        return json(result).get("id").asText();
    }
}
