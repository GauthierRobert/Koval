package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.pacing.dto.AthleteProfile;
import com.koval.trainingplannerbackend.pacing.dto.PacingPlanResponse;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/** A generated pacing plan saved by an athlete, with the inputs that produced it. */
@Getter
@Setter
@Document(collection = "pacing_plans")
@CompoundIndex(name = "user_created_idx", def = "{'userId': 1, 'createdAt': -1}")
public class PacingPlan {

    @Id
    private String id;

    private String userId;
    private String label;
    private String raceId;
    private String goalId;
    private String discipline; // SWIM | BIKE | RUN | TRIATHLON
    private AthleteProfile athleteProfile;
    private int bikeLoops = 1;
    private int runLoops = 1;
    private PacingPlanResponse plan;

    private Instant createdAt;
}
