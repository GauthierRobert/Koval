package com.koval.trainingplannerbackend.mcp;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.training.model.SportType;
import com.koval.trainingplannerbackend.training.zone.Zone;
import com.koval.trainingplannerbackend.training.zone.ZoneReferenceType;
import com.koval.trainingplannerbackend.training.zone.ZoneSystem;
import com.koval.trainingplannerbackend.training.zone.ZoneSystemService;
import com.koval.trainingplannerbackend.training.zone.ZoneUtils;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * MCP tool adapter for zone system management.
 * Zone systems define intensity zones (e.g. Z1-Z7) for training prescription.
 */
@Service
public class McpZoneTools {

    private final ZoneSystemService zoneSystemService;

    public McpZoneTools(ZoneSystemService zoneSystemService) {
        this.zoneSystemService = zoneSystemService;
    }

    @Tool(description = "List the zone systems you created (custom zones; coaches share them with their "
            + "athletes): id, name, sport, reference type (FTP, THRESHOLD_PACE, CSS...), number of zones and "
            + "whether it is your default for that sport. Lean list without bounds: read one with "
            + "getZoneSystem. Zones you use as an athlete (including your coach's) are in getAthleteContext.")
    public List<ZoneSystemSummary> listZoneSystems() {
        return zoneSystemService.getZoneSystemsForCoach(SecurityUtils.getCurrentUserId()).stream()
                .map(ZoneSystemSummary::from)
                .toList();
    }

    public record ZoneSystemSummary(String id, String name, String sport, String referenceType,
                                    int zoneCount, boolean defaultForSport) {
        static ZoneSystemSummary from(ZoneSystem zs) {
            return new ZoneSystemSummary(zs.getId(), zs.getName(),
                    zs.getSportType() != null ? zs.getSportType().name() : null,
                    zs.getReferenceType() != null ? zs.getReferenceType().name() : null,
                    zs.getZones() != null ? zs.getZones().size() : 0,
                    Boolean.TRUE.equals(zs.getDefaultForSport()));
        }
    }

    @Tool(description = "Get a full zone system by id: name, sport, reference metric, and the ordered list of zones with their label and percentage bounds. The user's zone systems (with bounds and the per-sport default flag) are already returned by getAthleteContext — call this only when you need a system by id that isn't in that payload.")
    public ZoneSystem getZoneSystem(
            @ToolParam(description = "Zone system id") String systemId) {
        String userId = SecurityUtils.getCurrentUserId();
        return zoneSystemService.getZoneSystemWithAccess(systemId, userId);
    }

    @Tool(description = "Given a raw value (watts for a power zone system, seconds per km or per 100m for a "
            + "pace/CSS system, bpm for a heart-rate system) and the reference value (FTP, threshold pace, CSS, "
            + "LTHR or max HR), resolve which zone the value falls in. Pace is converted to % of reference SPEED "
            + "(higher % = faster). A value belongs to the last zone whose low bound it reaches (90.5% between "
            + "76-90 and 91-105 is the 76-90 zone); below the first zone it is the first zone, above the last "
            + "the last. Returns the zone label, bounds and index.")
    public String resolveZone(
            @ToolParam(description = "Zone system id") String systemId,
            @ToolParam(description = "Raw value to classify (e.g. 250 for 250W, 270 for 4:30/km, 150 for 150 bpm)") double value,
            @ToolParam(description = "Reference value in the same unit (e.g. FTP in watts, threshold pace in sec/km)") double referenceValue) {
        if (referenceValue <= 0) return "Error: referenceValue must be > 0.";
        String userId = SecurityUtils.getCurrentUserId();
        ZoneSystem zs = zoneSystemService.getZoneSystemWithAccess(systemId, userId);
        if (zs.getZones() == null || zs.getZones().isEmpty()) return "Error: zone system has no zones.";
        if (value <= 0) return "Error: value must be > 0.";
        boolean pace = zs.getReferenceType() != null && zs.getReferenceType().isPace();
        // Pace zones are bounds in % of reference speed (higher % = faster): 4:50/km against a
        // 4:30/km threshold is 93%, not 107%.
        double percent = pace ? 100.0 * referenceValue / value : 100.0 * value / referenceValue;
        int i = ZoneUtils.zoneIndex(percent, zs.getZones());
        Zone z = zs.getZones().get(i);
        return String.format(java.util.Locale.US,
                "Zone %d (%s): %d-%d%% of reference — value %.1f = %.1f%%",
                i + 1, z.label(), z.low(), z.high(), value, percent);
    }

    @Tool(description = "Permanently delete a zone system you own (custom zones you created). Built-in defaults cannot be deleted. Returns a confirmation message.")
    public String deleteZoneSystem(
            @ToolParam(description = "Zone system ID (from getAthleteContext or createZoneSystem)") String zoneSystemId) {
        zoneSystemService.deleteZoneSystem(zoneSystemId, SecurityUtils.getCurrentUserId());
        return "Zone system " + zoneSystemId + " deleted.";
    }

    @Tool(description = "Create a new zone system defining intensity zones for a sport. Each zone has a label, "
            + "low/high integer bounds in % of the reference, an optional description and an optional target (the % a "
            + "workout block gets when it asks for that zone by label, e.g. 'Z2'; default: middle of the range). "
            + "Reference types: FTP, VO2MAX_POWER (power, % of watts); THRESHOLD_PACE, VO2MAX_PACE, CSS, PACE_5K, "
            + "PACE_10K, PACE_HALF_MARATHON, PACE_MARATHON (pace: % of the reference SPEED, so higher % = faster: "
            + "running Z1 easy 0-75%, threshold 96-105%, VO2max 106%+; never 129-150% for easy running); "
            + "THRESHOLD_HR, MAX_HR (heart rate, % of LTHR or max HR: used to analyse sessions, never for workout "
            + "targets); CUSTOM. Zones must be listed easiest first with increasing low bounds; a high of 200+ "
            + "means no upper limit. Koval's built-in tables are in getAthleteContext (defaultZones). "
            + "Set defaultForSport=true to make it the default for the sport: a sport has one default power/pace "
            + "system (workout zone targets resolve against it) and one default heart-rate system.")
    public ZoneSystem createZoneSystem(
            @ToolParam(description = "Zone system name (e.g. 'Coggan Power Zones')") String name,
            @ToolParam(description = "Sport: CYCLING, RUNNING, SWIMMING, or BRICK") SportType sportType,
            @ToolParam(description = "Reference metric type") ZoneReferenceType referenceType,
            @ToolParam(description = "Reference display name (e.g. 'FTP', 'CSS', 'LTHR')") String referenceName,
            @ToolParam(required = false, description = "Unit (e.g. 'W', 'sec/km', 'bpm'). Required for CUSTOM type.") String referenceUnit,
            @ToolParam(description = "Zones, easiest first: label, low (%), high (%); description and target (%) may be left out") List<Zone> zones,
            @ToolParam(required = false, description = "true to make this the default for its sport and kind "
                    + "(power/pace or heart rate), replacing the previous one. Default false.") Boolean defaultForSport) {
        String userId = SecurityUtils.getCurrentUserId();
        ZoneSystem zs = new ZoneSystem();
        zs.setCoachId(userId);
        zs.setName(name);
        zs.setSportType(sportType);
        zs.setReferenceType(referenceType);
        zs.setReferenceName(referenceName);
        zs.setReferenceUnit(referenceUnit);
        zs.setZones(zones);
        zs.setDefaultForSport(Boolean.TRUE.equals(defaultForSport));
        return zoneSystemService.createZoneSystem(zs);
    }

    @Tool(description = "Make a zone system you own the default for its sport, or stop it being the default. "
            + "A sport has one default power/pace system (workout zone targets such as 'Z2' resolve against it; "
            + "without one, Koval's built-in zones are used) and one default heart-rate system (session analysis); "
            + "setting a default replaces the previous default of the same kind only. Returns the updated system.")
    public ZoneSystem setDefaultZoneSystem(
            @ToolParam(description = "Zone system ID (from listZoneSystems or createZoneSystem)") String zoneSystemId,
            @ToolParam(required = false, description = "true (default) to make it the default, false to unset it") Boolean isDefault) {
        return zoneSystemService.setDefaultForSport(zoneSystemId, SecurityUtils.getCurrentUserId(),
                !Boolean.FALSE.equals(isDefault));
    }
}
