package com.koval.trainingplannerbackend.club.test;

import com.koval.trainingplannerbackend.auth.UserService;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.membership.ClubMemberRole;
import com.koval.trainingplannerbackend.club.membership.ClubMemberStatus;
import com.koval.trainingplannerbackend.club.membership.ClubMembership;
import com.koval.trainingplannerbackend.club.test.dto.RecordResultRequest;
import com.koval.trainingplannerbackend.club.test.dto.SegmentResultValueDto;
import com.koval.trainingplannerbackend.club.test.formula.ClubTestFormulaEvaluator;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ClubTestResultServiceTest {

    private ClubTestResultRepository resultRepository;
    private ClubAuthorizationService clubAuth;
    private UserService userService;
    private ClubTestResultService service;

    @BeforeEach
    void setUp() {
        resultRepository = mock(ClubTestResultRepository.class);
        ClubTestService testService = mock(ClubTestService.class);
        ClubTestIterationService iterationService = mock(ClubTestIterationService.class);
        clubAuth = mock(ClubAuthorizationService.class);
        userService = mock(UserService.class);
        service = new ClubTestResultService(resultRepository, testService, iterationService, clubAuth,
                new ClubTestFormulaEvaluator(), userService);

        ClubMembership coach = new ClubMembership();
        coach.setRole(ClubMemberRole.COACH);
        coach.setStatus(ClubMemberStatus.ACTIVE);
        when(clubAuth.requireActiveMember("coach", "club")).thenReturn(coach);
        when(testService.requireInClub("test", "club")).thenReturn(new ClubTest());

        ClubTestIteration iteration = new ClubTestIteration();
        iteration.setId("it");
        iteration.setStatus(IterationStatus.OPEN);
        TestSegment seg = new TestSegment();
        seg.setId("seg");
        iteration.setSegments(List.of(seg));
        ReferenceUpdateRule rule = new ReferenceUpdateRule();
        rule.setId("rule");
        rule.setFormulaExpression("#seg_seg * 1");
        iteration.setReferenceUpdates(List.of(rule));
        when(iterationService.requireForTest("it", "test")).thenReturn(iteration);
    }

    @Test
    void coachCannotRecordResultForNonMember() {
        when(clubAuth.isActiveMember("outsider", "club")).thenReturn(false);
        RecordResultRequest req = new RecordResultRequest("outsider", Map.of("seg", new SegmentResultValueDto(100, SegmentResultUnit.SECONDS, null)), null);

        assertThrows(ValidationException.class,
                () -> service.recordOrUpdate("coach", "club", "test", "it", req));
        verify(resultRepository, never()).save(any());
    }

    @Test
    void coachCannotApplyReferencesToFormerMember() {
        ClubTestResult result = new ClubTestResult();
        result.setId("r");
        result.setIterationId("it");
        result.setClubId("club");
        result.setAthleteId("left-the-club");
        when(resultRepository.findById("r")).thenReturn(Optional.of(result));
        when(clubAuth.isActiveMember("left-the-club", "club")).thenReturn(false);

        assertThrows(ValidationException.class,
                () -> service.applyReferences("coach", "club", "test", "it", "r", null));
        verify(userService, never()).applyTestReferenceUpdate(anyString(), any(), any(), any());
    }
}
