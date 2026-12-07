package com.koval.trainingplannerbackend.training.zone;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.data.annotation.PersistenceCreator;


/**
 * One zone of a {@link ZoneSystem}. Bounds are integer percentages of the system's reference
 * (speed for pace references: higher % = faster). A value belongs to the last zone whose
 * {@code low} it reaches ({@link ZoneUtils#zoneIndex}); {@code high} is the displayed top of the
 * range, and a {@code high} of {@value ZoneUtils#OPEN_TOP} or more means "no upper limit".
 *
 * @param label zone label matched against workout zone targets (e.g. "Z2"); {@code name} is accepted as an alias
 * @param low  Generic lower bound (%)
 * @param high Generic upper bound (%)
 * @param description optional free text; not required in the MCP {@code createZoneSystem} input schema
 * @param target optional % a workout block gets when it targets this zone by label; when absent
 *               see {@link #targetPercent()}
 */
public record Zone(@JsonAlias("name") String label,
                   @JsonAlias("lowerPercent") int low,
                   @JsonAlias("upperPercent") int high,
                   @JsonProperty(required = false) String description,
                   @JsonProperty(required = false) Integer target) {

    @JsonCreator
    @PersistenceCreator
    public Zone {
    }

    public Zone(String label, int low, int high, String description) {
        this(label, low, high, description, null);
    }

    /**
     * The % a block targeting this zone is prescribed at: the explicit {@link #target()} when set,
     * otherwise a representative value. The middle of the range, except that a zone starting at 0
     * uses 90 % of its top (a 0-55 % recovery zone is ridden at ~50 %, not 27 %) and an open-top
     * zone uses its floor + 10.
     */
    public int targetPercent() {
        if (target != null && target > 0) return target;
        if (low <= 0) return (int) Math.round(high * 0.9);
        if (high >= ZoneUtils.OPEN_TOP) return low + 10;
        return (low + high) / 2;
    }
}
