package com.koval.trainingplannerbackend.pacing;

import com.koval.trainingplannerbackend.pacing.dto.PacingPlanResponse;
import com.koval.trainingplannerbackend.pacing.dto.PacingSegment;
import com.koval.trainingplannerbackend.pacing.dto.PacingSummary;

import java.util.List;
import java.util.Locale;

/** Renders a pacing plan as CSV: one row per segment, cumulative time per discipline. */
final class PacingPlanCsvExporter {

    static final String HEADER = "discipline,start_km,end_km,gradient_pct,elevation_m,target_power_w,"
            + "target_pace,speed_kmh,headwind_kmh,segment_time_s,cumulative_time,cumulative_fatigue,nutrition";

    private PacingPlanCsvExporter() {}

    static String toCsv(PacingPlanResponse plan) {
        StringBuilder sb = new StringBuilder(HEADER).append('\n');
        if (plan == null) return sb.toString();
        appendSwim(sb, plan.swimSummary());
        appendSegments(sb, plan.bikeSegments());
        appendSegments(sb, plan.runSegments());
        return sb.toString();
    }

    private static void appendSwim(StringBuilder sb, PacingSummary swim) {
        if (swim == null) return;
        sb.append(String.join(",", "SWIM", km(0), km(swim.totalDistance()), "", "", "",
                cell(swim.averagePace()), "", "", num(swim.estimatedTotalTime()),
                clock(swim.estimatedTotalTime()), "", cell(swim.nutritionPlan()))).append('\n');
    }

    private static void appendSegments(StringBuilder sb, List<PacingSegment> segments) {
        if (segments == null) return;
        double cumulative = 0;
        for (PacingSegment s : segments) {
            cumulative += s.estimatedSegmentTime();
            sb.append(String.join(",",
                    cell(s.discipline()),
                    km(s.startDistance()),
                    km(s.endDistance()),
                    String.format(Locale.US, "%.1f", s.gradient()),
                    String.format(Locale.US, "%.0f", s.elevation()),
                    s.targetPower() == null ? "" : String.valueOf(s.targetPower()),
                    cell(s.targetPace()),
                    s.estimatedSpeedKmh() == null ? "" : String.format(Locale.US, "%.1f", s.estimatedSpeedKmh()),
                    s.headwindKmh() == null ? "" : String.format(Locale.US, "%.1f", s.headwindKmh()),
                    num(s.estimatedSegmentTime()),
                    clock(cumulative),
                    String.format(Locale.US, "%.3f", s.cumulativeFatigue()),
                    cell(s.nutritionSuggestion())
            )).append('\n');
        }
    }

    private static String km(double meters) {
        return String.format(Locale.US, "%.2f", meters / 1000.0);
    }

    private static String num(double seconds) {
        return String.format(Locale.US, "%.0f", seconds);
    }

    static String clock(double seconds) {
        long total = Math.round(seconds);
        return String.format(Locale.US, "%d:%02d:%02d", total / 3600, (total % 3600) / 60, total % 60);
    }

    /**
     * Quotes a text cell. Cells starting with a formula character are prefixed with an apostrophe so a
     * spreadsheet does not evaluate them (the plan body comes from the client when saved).
     */
    static String cell(String value) {
        if (value == null || value.isEmpty()) return "";
        String v = value;
        if ("=+-@\t\r".indexOf(v.charAt(0)) >= 0) v = "'" + v;
        return "\"" + v.replace("\"", "\"\"") + "\"";
    }
}
