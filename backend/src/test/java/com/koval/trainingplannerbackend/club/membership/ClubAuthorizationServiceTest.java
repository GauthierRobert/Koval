package com.koval.trainingplannerbackend.club.membership;

import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static com.koval.trainingplannerbackend.club.membership.ClubMembershipServiceTest.membership;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ClubAuthorizationServiceTest {

    private final ClubMembershipRepository repo = mock(ClubMembershipRepository.class);
    private final ClubAuthorizationService auth = new ClubAuthorizationService(repo);

    @Test
    void pendingMembershipNeverGrantsAdminOrOwnerPrivileges() {
        given(ClubMemberRole.OWNER, ClubMemberStatus.PENDING);
        assertThrows(ForbiddenOperationException.class, () -> auth.requireAdminOrOwner("u", "c"));
        assertFalse(auth.isActiveOwner("u", "c"));
    }

    @Test
    void pendingMembershipNeverGrantsCoachPrivileges() {
        given(ClubMemberRole.COACH, ClubMemberStatus.PENDING);
        assertThrows(ForbiddenOperationException.class, () -> auth.requireAdminOrCoach("u", "c"));
        assertFalse(auth.isAdminOrCoach("u", "c"));
        assertFalse(auth.isActiveMember("u", "c"));
    }

    @Test
    void activeAdminPasses() {
        given(ClubMemberRole.ADMIN, ClubMemberStatus.ACTIVE);
        assertDoesNotThrow(() -> auth.requireAdminOrOwner("u", "c"));
        assertDoesNotThrow(() -> auth.requireAdminOrCoach("u", "c"));
        assertTrue(auth.isActiveMember("u", "c"));
    }

    @Test
    void activeMemberIsNotAdmin() {
        given(ClubMemberRole.MEMBER, ClubMemberStatus.ACTIVE);
        assertThrows(ForbiddenOperationException.class, () -> auth.requireAdminOrOwner("u", "c"));
        assertThrows(ForbiddenOperationException.class, () -> auth.requireAdminOrCoach("u", "c"));
    }

    private void given(ClubMemberRole role, ClubMemberStatus status) {
        when(repo.findByClubIdAndUserId("c", "u"))
                .thenReturn(Optional.of(membership("m", "c", "u", role, status)));
    }
}
