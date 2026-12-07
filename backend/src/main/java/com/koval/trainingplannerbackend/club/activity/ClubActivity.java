package com.koval.trainingplannerbackend.club.activity;

import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Getter
@Setter
@Document(collection = "club_activities")
// Activity feed: findByClubIdOrderByOccurredAtDesc (paged) is served by the index without a sort.
@CompoundIndex(name = "clubId_occurredAt_idx", def = "{'clubId': 1, 'occurredAt': -1}")
public class ClubActivity {
    @Id
    private String id;

    @Indexed
    private String clubId;

    private ClubActivityType type;
    private String actorId;
    private String targetId;
    private String targetTitle;
    private LocalDateTime occurredAt;
}
