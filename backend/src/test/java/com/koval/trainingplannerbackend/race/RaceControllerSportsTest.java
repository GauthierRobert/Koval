package com.koval.trainingplannerbackend.race;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class RaceControllerSportsTest {

    @Test
    void normalizeSports_splitsTrimsUppercasesDedupesAndSorts() {
        assertThat(RaceController.normalizeSports(List.of("running, cycling", "RUNNING", " ")))
                .containsExactly("CYCLING", "RUNNING");
        assertThat(RaceController.normalizeSports(null)).isEmpty();
    }
}
