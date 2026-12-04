package com.koval.trainingplannerbackend.training.zone;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonProperty;


/**
 * @param low  Generic lower bound (%, sec/km, sec/100m)
 * @param high Generic upper bound
 * @param description optional free text; not required in the MCP {@code createZoneSystem} input schema
 */
public record Zone(String label,
                   @JsonAlias("lowerPercent") int low,
                   @JsonAlias("upperPercent") int high,
                   @JsonProperty(required = false) String description) {

}
