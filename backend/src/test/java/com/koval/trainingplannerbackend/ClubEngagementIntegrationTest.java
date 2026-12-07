package com.koval.trainingplannerbackend;

import com.fasterxml.jackson.databind.JsonNode;
import com.koval.trainingplannerbackend.club.feed.ClubFeedEvent;
import com.koval.trainingplannerbackend.club.feed.ClubFeedEventRepository;
import com.koval.trainingplannerbackend.club.feed.ClubFeedEventStore;
import com.koval.trainingplannerbackend.club.feed.ClubFeedEventType;
import com.koval.trainingplannerbackend.club.feed.ClubFeedSpotlightService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the coach engagement toolkit:
 * reactions, threaded replies, mentions, member spotlight, engagement insights.
 */
class ClubEngagementIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private ClubFeedEventRepository feedEventRepository;

    @Autowired
    private ClubFeedSpotlightService spotlightService;

    @Autowired
    private ClubFeedEventStore feedEventStore;

    private String coachToken;
    private String memberToken;
    private String otherToken;

    @BeforeEach
    void setup() throws Exception {
        super.cleanDatabase();
        coachToken = loginCoach("coach1");
        memberToken = loginAthlete("member1");
        otherToken = loginAthlete("member2");
    }

    @Test
    @DisplayName("Reactions toggle on a feed event and broadcast counts")
    void reactionsToggle() throws Exception {
        String clubId = createClubAndJoin();
        String eventId = postAnnouncement(clubId, "Hello team");

        // Member reacts with 'fire' — count goes from 0 to 1
        mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId + "/reactions")
                        .header("Authorization", bearer(memberToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emoji\":\"fire\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emoji").value("fire"))
                .andExpect(jsonPath("$.count").value(1))
                .andExpect(jsonPath("$.userReacted").value(true));

        // Same member toggles again — removes
        mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId + "/reactions")
                        .header("Authorization", bearer(memberToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emoji\":\"fire\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(0))
                .andExpect(jsonPath("$.userReacted").value(false));
    }

    @Test
    @DisplayName("Reactions reject unknown emoji")
    void reactionsRejectUnknownEmoji() throws Exception {
        String clubId = createClubAndJoin();
        String eventId = postAnnouncement(clubId, "Hi");

        mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId + "/reactions")
                        .header("Authorization", bearer(memberToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emoji\":\"poop\"}"))
                .andExpect(status().is4xxClientError());
    }

    @Test
    @DisplayName("Threaded reply attaches a parentCommentId; second-level replies rejected")
    void threadedReply() throws Exception {
        String clubId = createClubAndJoin();
        String eventId = postAnnouncement(clubId, "Discuss this");

        // Member adds top-level comment
        MvcResult cm = mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId + "/comments")
                        .header("Authorization", bearer(memberToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"First\"}"))
                .andExpect(status().isOk())
                .andReturn();
        String commentId = objectMapper.readTree(cm.getResponse().getContentAsString())
                .get("id").asText();

        // Coach replies under the comment
        MvcResult rp = mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId
                                + "/comments/" + commentId + "/replies")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"Reply!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.parentCommentId").value(commentId))
                .andReturn();
        String replyId = objectMapper.readTree(rp.getResponse().getContentAsString())
                .get("id").asText();

        // Reply-on-reply rejected (single-level)
        mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId
                                + "/comments/" + replyId + "/replies")
                        .header("Authorization", bearer(memberToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"Nope\"}"))
                .andExpect(status().is4xxClientError());
    }

    @Test
    @DisplayName("Mentions in announcement persist mentionRefs for valid active members and drop forged IDs")
    void mentionsPersistedAndForgedDropped() throws Exception {
        String clubId = createClubAndJoin();

        MvcResult res = mockMvc.perform(post("/api/clubs/" + clubId + "/feed/announcements")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"content":"Welcome @member1 and @ghost",
                                 "mediaIds":[],
                                 "mentionUserIds":["member1","not-a-member-xyz"]}
                                """))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode body = objectMapper.readTree(res.getResponse().getContentAsString());
        JsonNode refs = body.get("mentionRefs");
        assertThat(refs.isArray()).isTrue();
        assertThat(refs.size()).isEqualTo(1);
        assertThat(refs.get(0).get("userId").asText()).isEqualTo("member1");
    }

    @Test
    @DisplayName("Mention suggest endpoint returns active members filtered by query")
    void mentionSuggest() throws Exception {
        String clubId = createClubAndJoin();

        mockMvc.perform(get("/api/clubs/" + clubId + "/feed/mentions/suggest")
                        .header("Authorization", bearer(coachToken))
                        .param("q", "member"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2)); // member1 + member2 -name suffixes match
    }

    @Test
    @DisplayName("Member cannot create a spotlight; coach can; spotlight is pinned")
    void spotlightCreate() throws Exception {
        String clubId = createClubAndJoin();

        mockMvc.perform(post("/api/clubs/" + clubId + "/feed/spotlights")
                        .header("Authorization", bearer(memberToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"spotlightedUserId":"member1","title":"Self promo",
                                 "message":"hi","badge":"PR","mediaIds":[],"expiresInDays":7,
                                 "mentionUserIds":[]}
                                """))
                .andExpect(status().is4xxClientError());

        MvcResult ok = mockMvc.perform(post("/api/clubs/" + clubId + "/feed/spotlights")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"spotlightedUserId":"member1","title":"Sub-3 marathon!",
                                 "message":"Great work","badge":"PR","mediaIds":[],
                                 "expiresInDays":7,"mentionUserIds":[]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.type").value("MEMBER_SPOTLIGHT"))
                .andExpect(jsonPath("$.pinned").value(true))
                .andExpect(jsonPath("$.spotlightedUserId").value("member1"))
                .andExpect(jsonPath("$.spotlightBadge").value("PR"))
                .andReturn();

        assertThat(objectMapper.readTree(ok.getResponse().getContentAsString())
                .get("spotlightExpiresAt").asText()).isNotEmpty();
    }

    @Test
    @DisplayName("Spotlight expiry scheduler unpins past spotlights")
    void spotlightExpiryUnpins() throws Exception {
        String clubId = createClubAndJoin();

        mockMvc.perform(post("/api/clubs/" + clubId + "/feed/spotlights")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"spotlightedUserId":"member1","title":"Quick",
                                 "message":"x","badge":"GRIT","mediaIds":[],
                                 "expiresInDays":1,"mentionUserIds":[]}
                                """))
                .andExpect(status().isOk());

        // Force expiry: rewind expiresAt into the past, then run the unpin pass.
        List<ClubFeedEvent> spotlights = feedEventRepository
                .findByClubIdAndTypeOrderByCreatedAtDesc(clubId,
                        ClubFeedEventType.MEMBER_SPOTLIGHT,
                        org.springframework.data.domain.PageRequest.of(0, 5));
        assertThat(spotlights).hasSize(1);
        ClubFeedEvent ev = spotlights.get(0);
        ev.setSpotlightExpiresAt(LocalDateTime.now().minusHours(1));
        feedEventRepository.save(ev);

        int unpinned = spotlightService.unpinExpiredSpotlights(LocalDateTime.now());
        assertThat(unpinned).isEqualTo(1);

        ClubFeedEvent reloaded = feedEventRepository.findById(ev.getId()).orElseThrow();
        assertThat(reloaded.getPinned()).isFalse();
    }

    @Test
    @DisplayName("Engagement insights are coach/admin only and return per-member rows")
    void engagementInsightsCoachOnly() throws Exception {
        String clubId = createClubAndJoin();

        // Member 403
        mockMvc.perform(get("/api/clubs/" + clubId + "/feed/engagement-insights")
                        .header("Authorization", bearer(memberToken))
                        .param("days", "30"))
                .andExpect(status().is4xxClientError());

        // Coach 200 with a row per active member (coach + 2 athletes = 3)
        mockMvc.perform(get("/api/clubs/" + clubId + "/feed/engagement-insights")
                        .header("Authorization", bearer(coachToken))
                        .param("days", "30"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days").value(30))
                .andExpect(jsonPath("$.members.length()").value(3));
    }

    @Test
    @DisplayName("Comment reaction toggles emoji set on the embedded comment")
    void commentReactionToggle() throws Exception {
        String clubId = createClubAndJoin();
        String eventId = postAnnouncement(clubId, "react under me");

        MvcResult cm = mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId + "/comments")
                        .header("Authorization", bearer(memberToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"first\"}"))
                .andExpect(status().isOk())
                .andReturn();
        String commentId = objectMapper.readTree(cm.getResponse().getContentAsString())
                .get("id").asText();

        mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId
                                + "/comments/" + commentId + "/reactions")
                        .header("Authorization", bearer(otherToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emoji\":\"clap\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.commentId").value(commentId))
                .andExpect(jsonPath("$.emoji").value("clap"))
                .andExpect(jsonPath("$.count").value(1));
    }

    @Test
    @DisplayName("Reactions and comments from several members are all kept; empty emoji sets are dropped")
    void reactionsAndCommentsFromSeveralMembersAreKept() throws Exception {
        String clubId = createClubAndJoin();
        String eventId = postAnnouncement(clubId, "Everyone react");

        react(clubId, eventId, memberToken, "fire").andExpect(jsonPath("$.count").value(1));
        react(clubId, eventId, otherToken, "fire")
                .andExpect(jsonPath("$.count").value(2))
                .andExpect(jsonPath("$.userReacted").value(true));
        react(clubId, eventId, coachToken, "heart").andExpect(jsonPath("$.count").value(1));
        String c1 = addComment(clubId, eventId, memberToken, "one");
        String c2 = addComment(clubId, eventId, otherToken, "two");

        ClubFeedEvent stored = feedEventRepository.findById(eventId).orElseThrow();
        assertThat(stored.getReactions().get("fire")).containsExactlyInAnyOrder("member1", "member2");
        assertThat(stored.getReactions().get("heart")).containsExactly("coach1");
        assertThat(stored.getComments()).extracting(ClubFeedEvent.CommentEntry::id).containsExactly(c1, c2);

        // Removing the last reaction of an emoji drops its key, as before.
        react(clubId, eventId, coachToken, "heart")
                .andExpect(jsonPath("$.count").value(0))
                .andExpect(jsonPath("$.userReacted").value(false));
        react(clubId, eventId, memberToken, "fire").andExpect(jsonPath("$.count").value(1));
        stored = feedEventRepository.findById(eventId).orElseThrow();
        assertThat(stored.getReactions()).containsOnlyKeys("fire");
        assertThat(stored.getReactions().get("fire")).containsExactly("member2");
        assertThat(stored.getComments()).hasSize(2);
    }

    @Test
    @DisplayName("Comment reactions, edit and delete update only their comment")
    void commentReactionsEditAndDelete() throws Exception {
        String clubId = createClubAndJoin();
        String eventId = postAnnouncement(clubId, "Thread");
        String c1 = addComment(clubId, eventId, memberToken, "first");
        String c2 = addComment(clubId, eventId, otherToken, "second");
        String reply = addReply(clubId, eventId, c1, coachToken, "reply");

        reactToComment(clubId, eventId, c1, otherToken, "clap").andExpect(jsonPath("$.count").value(1));
        reactToComment(clubId, eventId, c1, coachToken, "clap").andExpect(jsonPath("$.count").value(2));
        reactToComment(clubId, eventId, c2, memberToken, "fire").andExpect(jsonPath("$.count").value(1));

        // Edit keeps the reactions added by others.
        mockMvc.perform(put("/api/clubs/" + clubId + "/feed/" + eventId + "/comments/" + c1)
                        .header("Authorization", bearer(memberToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"first (edited)\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("first (edited)"))
                .andExpect(jsonPath("$.reactions.clap.length()").value(2))
                .andExpect(jsonPath("$.updatedAt").exists());
        // Only the author can edit.
        mockMvc.perform(put("/api/clubs/" + clubId + "/feed/" + eventId + "/comments/" + c1)
                        .header("Authorization", bearer(otherToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"hijack\"}"))
                .andExpect(status().is4xxClientError());

        // Un-react: the clap set keeps the other user; the last fire drops the key.
        reactToComment(clubId, eventId, c1, otherToken, "clap")
                .andExpect(jsonPath("$.count").value(1))
                .andExpect(jsonPath("$.userReacted").value(false));
        reactToComment(clubId, eventId, c2, memberToken, "fire").andExpect(jsonPath("$.count").value(0));

        ClubFeedEvent stored = feedEventRepository.findById(eventId).orElseThrow();
        ClubFeedEvent.CommentEntry first = stored.getComments().get(0);
        assertThat(first.content()).isEqualTo("first (edited)");
        assertThat(first.reactions().get("clap")).containsExactly("coach1");
        assertThat(stored.getComments().get(1).reactions()).isEmpty();

        // Unknown comment.
        reactToComment(clubId, eventId, "missing", memberToken, "clap").andExpect(status().is4xxClientError());

        // Deleting a top-level comment removes its replies, nothing else.
        mockMvc.perform(delete("/api/clubs/" + clubId + "/feed/" + eventId + "/comments/" + c1)
                        .header("Authorization", bearer(memberToken)))
                .andExpect(status().is2xxSuccessful());
        stored = feedEventRepository.findById(eventId).orElseThrow();
        assertThat(stored.getComments()).extracting(ClubFeedEvent.CommentEntry::id).containsExactly(c2);
        assertThat(reply).isNotBlank();
    }

    @Test
    @DisplayName("Photo enrichments are appended and detached atomically, author or admin only")
    void photoEnrichmentsPushAndPull() throws Exception {
        String clubId = createClubAndJoin();
        String eventId = postAnnouncement(clubId, "Pictures");
        LocalDateTime now = LocalDateTime.now();

        assertThat(feedEventStore.pushPhotoEnrichments(clubId, eventId, List.of(
                new ClubFeedEvent.MediaEnrichment("e1", "m1", "member1", "M1", null, now),
                new ClubFeedEvent.MediaEnrichment("e2", "m2", "member1", "M1", null, now)), now)).isTrue();
        assertThat(feedEventStore.pushPhotoEnrichments(clubId, eventId, List.of(
                new ClubFeedEvent.MediaEnrichment("e3", "m3", "member2", "M2", null, now)), now)).isTrue();
        assertThat(feedEventStore.pushPhotoEnrichments("other-club", eventId, List.of(
                new ClubFeedEvent.MediaEnrichment("e4", "m4", "member2", "M2", null, now)), now)).isFalse();
        addComment(clubId, eventId, memberToken, "nice");

        // Not the contributor, not an admin.
        mockMvc.perform(delete("/api/clubs/" + clubId + "/feed/" + eventId + "/photos/e1")
                        .header("Authorization", bearer(otherToken)))
                .andExpect(status().is4xxClientError());
        mockMvc.perform(delete("/api/clubs/" + clubId + "/feed/" + eventId + "/photos/e1")
                        .header("Authorization", bearer(memberToken)))
                .andExpect(status().is2xxSuccessful());
        mockMvc.perform(delete("/api/clubs/" + clubId + "/feed/" + eventId + "/photos/missing")
                        .header("Authorization", bearer(memberToken)))
                .andExpect(status().is4xxClientError());

        ClubFeedEvent stored = feedEventRepository.findById(eventId).orElseThrow();
        assertThat(stored.getPhotoEnrichments()).extracting(ClubFeedEvent.MediaEnrichment::id)
                .containsExactly("e2", "e3");
        assertThat(stored.getComments()).hasSize(1);
    }

    @Test
    @DisplayName("A legacy comment stored without reactions/mentions gets them as empty when touched, as before")
    void legacyCommentNormalizedOnReactionAndEdit() throws Exception {
        String clubId = createClubAndJoin();
        String eventId = postAnnouncement(clubId, "Old thread");
        org.bson.Document legacy = new org.bson.Document("_id", "legacy-1")
                .append("userId", "member1").append("displayName", "M1").append("content", "old");
        mongoTemplate.getCollection("club_feed_events").updateOne(
                new org.bson.Document("_id", new org.bson.types.ObjectId(eventId)),
                new org.bson.Document("$push", new org.bson.Document("comments", legacy)));

        reactToComment(clubId, eventId, "legacy-1", otherToken, "fire")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(1));
        ClubFeedEvent.CommentEntry stored = feedEventRepository.findById(eventId).orElseThrow().getComments().get(0);
        assertThat(stored.mentions()).isEmpty();
        assertThat(stored.reactions().get("fire")).containsExactly("member2");

        mongoTemplate.getCollection("club_feed_events").updateOne(
                new org.bson.Document("_id", new org.bson.types.ObjectId(eventId)),
                new org.bson.Document("$unset", new org.bson.Document("comments.0.mentions", "")
                        .append("comments.0.reactions", "")));
        mockMvc.perform(put("/api/clubs/" + clubId + "/feed/" + eventId + "/comments/legacy-1")
                        .header("Authorization", bearer(memberToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"edited\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mentions.length()").value(0));
        stored = feedEventRepository.findById(eventId).orElseThrow().getComments().get(0);
        assertThat(stored.content()).isEqualTo("edited");
        assertThat(stored.mentions()).isNotNull().isEmpty();
        assertThat(stored.reactions()).isNotNull().isEmpty();
    }

    // --- Helpers ---

    private org.springframework.test.web.servlet.ResultActions react(String clubId, String eventId,
                                                                     String token, String emoji) throws Exception {
        return mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId + "/reactions")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emoji\":\"" + emoji + "\"}"))
                .andExpect(status().isOk());
    }

    private org.springframework.test.web.servlet.ResultActions reactToComment(
            String clubId, String eventId, String commentId, String token, String emoji) throws Exception {
        return mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId
                        + "/comments/" + commentId + "/reactions")
                .header("Authorization", bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"emoji\":\"" + emoji + "\"}"));
    }

    private String addComment(String clubId, String eventId, String token, String content) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId + "/comments")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"" + content + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asText();
    }

    private String addReply(String clubId, String eventId, String parentId, String token, String content)
            throws Exception {
        MvcResult res = mockMvc.perform(post("/api/clubs/" + clubId + "/feed/" + eventId
                                + "/comments/" + parentId + "/replies")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"" + content + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asText();
    }

    private String createClubAndJoin() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/clubs")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Engagement Club","description":"d",
                                 "location":"Paris","visibility":"PUBLIC"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        String clubId = objectMapper.readTree(result.getResponse().getContentAsString())
                .get("id").asText();

        mockMvc.perform(post("/api/clubs/" + clubId + "/join")
                        .header("Authorization", bearer(memberToken)))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/clubs/" + clubId + "/join")
                        .header("Authorization", bearer(otherToken)))
                .andExpect(status().isOk());
        return clubId;
    }

    private String postAnnouncement(String clubId, String content) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/clubs/" + clubId + "/feed/announcements")
                        .header("Authorization", bearer(coachToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"" + content + "\",\"mediaIds\":[]}"))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asText();
    }

    @SuppressWarnings("unused")
    private void deleteSpotlight(String clubId, String eventId) throws Exception {
        mockMvc.perform(delete("/api/clubs/" + clubId + "/feed/spotlights/" + eventId)
                        .header("Authorization", bearer(coachToken)))
                .andExpect(status().isNoContent());
    }
}
