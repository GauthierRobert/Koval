package com.koval.trainingplannerbackend.club.invite;

import com.koval.trainingplannerbackend.club.ClubRepository;
import com.koval.trainingplannerbackend.club.activity.ClubActivityService;
import com.koval.trainingplannerbackend.club.group.ClubGroupRepository;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import org.junit.jupiter.api.Test;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ClubInviteCodeServiceTest {

    @Test
    void cachedInviteCodesStillRequireAuthorizationOnEveryCall() {
        ClubInviteCodeRepository codeRepo = mock(ClubInviteCodeRepository.class);
        ClubGroupRepository groupRepo = mock(ClubGroupRepository.class);
        ClubAuthorizationService auth = mock(ClubAuthorizationService.class);
        ClubInviteCodeService service = new ClubInviteCodeService(codeRepo, groupRepo,
                mock(ClubMembershipRepository.class), mock(ClubRepository.class), auth,
                mock(ClubActivityService.class), new ConcurrentMapCacheManager("clubInviteCodes"));

        ClubInviteCode code = new ClubInviteCode();
        code.setId("code1");
        code.setCode("ABCDEFGH");
        code.setClubId("club");
        when(codeRepo.findByClubId("club")).thenReturn(List.of(code));
        when(groupRepo.findAllById(anyList())).thenReturn(List.of());

        // Coach warms the cache.
        assertEquals(1, service.getClubInviteCodeResponses("coach", "club").size());

        // A non-coach hitting the warm cache must still be rejected.
        doThrow(new ForbiddenOperationException("nope")).when(auth).requireAdminOrCoach("outsider", "club");
        assertThrows(ForbiddenOperationException.class,
                () -> service.getClubInviteCodeResponses("outsider", "club"));

        // Second coach call is served from cache (repository hit once).
        service.getClubInviteCodeResponses("coach", "club");
        verify(codeRepo, times(1)).findByClubId("club");
    }
}
