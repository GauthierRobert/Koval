package com.koval.trainingplannerbackend.club.feed;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.koval.trainingplannerbackend.club.membership.ClubMembershipEndedEvent;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ClubFeedSseBroadcasterTest {

    @Test
    void membershipEnded_closesOnlyThatUsersStreamsForThatClub() {
        ClubFeedSseBroadcaster broadcaster =
                new ClubFeedSseBroadcaster(new ObjectMapper(), Optional.empty(), Runnable::run);
        broadcaster.register("club", "leaver");
        broadcaster.register("club", "leaver");
        broadcaster.register("club", "stayer");
        broadcaster.register("other", "leaver");

        broadcaster.onMembershipEnded(new ClubMembershipEndedEvent("club", "leaver"));

        assertEquals(1, broadcaster.openStreamCount("club"));
        assertEquals(1, broadcaster.openStreamCount("other"));
    }
}
