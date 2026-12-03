package com.koval.trainingplannerbackend.club.membership;

/**
 * Published after a user stops being a member of a club (left or was removed), so other club
 * features can revoke what the membership granted (e.g. open live-feed streams).
 */
public record ClubMembershipEndedEvent(String clubId, String userId) {
}
