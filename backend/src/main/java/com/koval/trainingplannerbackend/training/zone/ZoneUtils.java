package com.koval.trainingplannerbackend.training.zone;

import com.koval.trainingplannerbackend.training.model.SportType;

import java.util.List;

/**
 * Koval's built-in zones: the single source of truth for the default zone tables. Used when a
 * training has no {@code zoneSystemId} and the creator has no default for the sport, published to
 * MCP clients in {@code getAthleteContext} ({@code defaultZones}), and mirrored by the frontend
 * ({@code frontend/src/app/services/default-zones.json}) and the end-user skills
 * ({@code skills/koval-{athlete,coach}/resources/default-zones.md}); {@code DefaultZonesSyncTest}
 * fails when a copy drifts.
 *
 * <p>Bounds are integer % of the reference (FTP; threshold-pace or CSS <em>speed</em>, so higher %
 * = faster; LTHR or max HR). A value belongs to the last zone whose {@code low} it reaches
 * ({@link #zoneIndex}); a {@code high} of {@value #OPEN_TOP}+ is open-ended. Each power/pace zone
 * carries the {@code target} % a block gets when it asks for that zone by label.</p>
 *
 * <p>The returned instances are shared and must be treated as read-only.</p>
 */
public final class ZoneUtils {

    /** A zone {@code high} at or above this value has no upper limit. */
    public static final int OPEN_TOP = 200;

    private ZoneUtils() {}

    /** Coggan 7-zone power model — % FTP. */
    private static final ZoneSystem CYCLING_DEFAULT = build(
            SportType.CYCLING, "Default Cycling Zones (% FTP)",
            ZoneReferenceType.FTP, "FTP", "%",
            new Zone("Z1", 0,   55,  "Active Recovery", 50),
            new Zone("Z2", 56,  75,  "Endurance", 65),
            new Zone("Z3", 76,  90,  "Tempo", 83),
            new Zone("Z4", 91,  105, "Threshold", 98),
            new Zone("Z5", 106, 120, "VO2max", 113),
            new Zone("Z6", 121, 150, "Anaerobic", 135),
            new Zone("Z7", 151, 300, "Neuromuscular", 175));

    /** 5-zone running model — % of threshold-pace speed (higher % = faster); Z5 is open-ended. */
    private static final ZoneSystem RUNNING_DEFAULT = build(
            SportType.RUNNING, "Default Running Zones (% Threshold Pace)",
            ZoneReferenceType.THRESHOLD_PACE, "Threshold Pace", "%",
            new Zone("Z1", 0,   75,  "Easy", 70),
            new Zone("Z2", 76,  85,  "Endurance", 80),
            new Zone("Z3", 86,  95,  "Tempo", 90),
            new Zone("Z4", 96,  105, "Threshold", 100),
            new Zone("Z5", 106, 300, "VO2max", 110));

    /**
     * 5-zone swim model — % of CSS speed (higher % = faster than CSS pace).
     * Bounds derived from the pace formula: Z1 115–125% CSS pace, Z2 108–115%, Z3 100–108%,
     * Z4 95–100%, Z5 &lt;95% — converted via speed% = 10000 / pace%.
     */
    private static final ZoneSystem SWIMMING_DEFAULT = build(
            SportType.SWIMMING, "Default Swim Zones (% CSS)",
            ZoneReferenceType.CSS, "CSS", "%",
            new Zone("Z1", 80,  87,  "Recovery", 84),
            new Zone("Z2", 88,  93,  "Endurance", 90),
            new Zone("Z3", 94,  100, "Tempo", 97),
            new Zone("Z4", 101, 105, "Threshold", 103),
            new Zone("Z5", 106, 145, "VO2max / Sprint", 112));

    /** Brick uses cycling defaults — bike legs dominate intensity targets. */
    private static final ZoneSystem BRICK_DEFAULT = CYCLING_DEFAULT;

    /** Friel 7-zone cycling heart-rate model — % LTHR. */
    private static final ZoneSystem CYCLING_HR_DEFAULT = build(
            SportType.CYCLING, "Default Cycling HR Zones (% LTHR)",
            ZoneReferenceType.THRESHOLD_HR, "LTHR", "%",
            new Zone("Z1", 0,   80,  "Recovery"),
            new Zone("Z2", 81,  89,  "Aerobic"),
            new Zone("Z3", 90,  93,  "Tempo"),
            new Zone("Z4", 94,  99,  "Sub-threshold"),
            new Zone("Z5a", 100, 102, "Super-threshold"),
            new Zone("Z5b", 103, 106, "Aerobic capacity"),
            new Zone("Z5c", 107, 130, "Anaerobic capacity"));

    /** Friel 7-zone running heart-rate model — % LTHR. */
    private static final ZoneSystem RUNNING_HR_DEFAULT = build(
            SportType.RUNNING, "Default Running HR Zones (% LTHR)",
            ZoneReferenceType.THRESHOLD_HR, "LTHR", "%",
            new Zone("Z1", 0,   84,  "Recovery"),
            new Zone("Z2", 85,  89,  "Aerobic"),
            new Zone("Z3", 90,  94,  "Tempo"),
            new Zone("Z4", 95,  99,  "Sub-threshold"),
            new Zone("Z5a", 100, 102, "Super-threshold"),
            new Zone("Z5b", 103, 106, "Aerobic capacity"),
            new Zone("Z5c", 107, 130, "Anaerobic capacity"));

    /** 5-zone swim heart-rate model — % max HR (swim HR runs lower; LTHR is rarely tested in water). */
    private static final ZoneSystem SWIMMING_HR_DEFAULT = build(
            SportType.SWIMMING, "Default Swim HR Zones (% Max HR)",
            ZoneReferenceType.MAX_HR, "Max HR", "%",
            new Zone("Z1", 0,  60,  "Recovery"),
            new Zone("Z2", 61, 70,  "Endurance"),
            new Zone("Z3", 71, 80,  "Tempo"),
            new Zone("Z4", 81, 90,  "Threshold"),
            new Zone("Z5", 91, 100, "VO2max"));

    /**
     * Index of the zone {@code percent} falls in: the last zone whose {@code low} it reaches, so
     * the gap between two integer ranges (90.5 % between 76-90 and 91-105) belongs to the lower
     * zone and a value equal to a zone's {@code low} to that zone. Below every zone → the lowest
     * zone; above every {@code high} → the top zone. -1 only when there are no zones.
     * The same rule is used by the frontend ({@code ZoneClassificationService.classifyZone}).
     */
    public static int zoneIndex(double percent, List<Zone> zones) {
        if (zones == null || zones.isEmpty()) return -1;
        int best = -1;
        int lowest = 0;
        for (int i = 0; i < zones.size(); i++) {
            Zone z = zones.get(i);
            if (z.low() < zones.get(lowest).low()) lowest = i;
            if (z.low() <= percent && (best < 0 || z.low() > zones.get(best).low())) best = i;
        }
        return best >= 0 ? best : lowest;
    }

    /** Default % of a warm-up block with no target (notation {@code W}, builder presets). */
    public static int warmupPercent(SportType sport) {
        return switch (sport == null ? SportType.CYCLING : sport) {
            case CYCLING, BRICK -> 55;
            case RUNNING -> 70;
            case SWIMMING -> 84;
        };
    }

    /** Default % of a cool-down block with no target (notation {@code C}, builder presets). */
    public static int cooldownPercent(SportType sport) {
        return switch (sport == null ? SportType.CYCLING : sport) {
            case CYCLING, BRICK -> 50;
            case RUNNING -> 68;
            case SWIMMING -> 82;
        };
    }

    /** Every built-in zone system: power/pace first, then heart rate, for cycling, running, swimming. */
    public static List<ZoneSystem> allDefaults() {
        return List.of(CYCLING_DEFAULT, RUNNING_DEFAULT, SWIMMING_DEFAULT,
                CYCLING_HR_DEFAULT, RUNNING_HR_DEFAULT, SWIMMING_HR_DEFAULT);
    }

    /**
     * Returns the built-in heart-rate zone system for the given sport (Friel % LTHR for cycling,
     * running and brick, % max HR for swimming). Never {@code null}; cycling when {@code sport} is null.
     */
    public static ZoneSystem getDefaultHeartRateZoneSystem(SportType sport) {
        if (sport == null) return CYCLING_HR_DEFAULT;
        return switch (sport) {
            case CYCLING, BRICK -> CYCLING_HR_DEFAULT;
            case RUNNING -> RUNNING_HR_DEFAULT;
            case SWIMMING -> SWIMMING_HR_DEFAULT;
        };
    }

    /**
     * Returns the built-in default zone system for the given sport. Never {@code null};
     * falls back to cycling when {@code sport} is {@code null}.
     */
    public static ZoneSystem getDefaultZoneSystem(SportType sport) {
        if (sport == null) return CYCLING_DEFAULT;
        return switch (sport) {
            case CYCLING  -> CYCLING_DEFAULT;
            case RUNNING  -> RUNNING_DEFAULT;
            case SWIMMING -> SWIMMING_DEFAULT;
            case BRICK    -> BRICK_DEFAULT;
        };
    }

    private static ZoneSystem build(SportType sport, String name,
                                    ZoneReferenceType refType, String refName, String refUnit,
                                    Zone... zones) {
        ZoneSystem zs = new ZoneSystem();
        zs.setName(name);
        zs.setSportType(sport);
        zs.setReferenceType(refType);
        zs.setReferenceName(refName);
        zs.setReferenceUnit(refUnit);
        zs.setZones(List.of(zones));
        return zs;
    }
}
