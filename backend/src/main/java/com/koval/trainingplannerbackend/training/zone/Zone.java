package com.koval.trainingplannerbackend.training.zone;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonProperty;


/**
 * @param label zone label matched against workout zone targets (e.g. "Z2"); {@code name} is accepted as an alias
 * @param low  Generic lower bound (%, sec/km, sec/100m)
 * @param high Generic upper bound
 * @param description optional free text; not required in the MCP {@code createZoneSystem} input schema
 */
public record Zone(@JsonAlias("name") String label,
                   @JsonAlias("lowerPercent") int low,
                   @JsonAlias("upperPercent") int high,
                   @JsonProperty(required = false) String description) {

}
