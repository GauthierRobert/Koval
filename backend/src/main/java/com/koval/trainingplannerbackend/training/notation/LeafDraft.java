package com.koval.trainingplannerbackend.training.notation;

import com.koval.trainingplannerbackend.training.model.BlockType;
import com.koval.trainingplannerbackend.training.model.StrokeType;
import com.koval.trainingplannerbackend.training.model.SwimEquipment;
import com.koval.trainingplannerbackend.training.model.TransitionType;
import com.koval.trainingplannerbackend.training.model.WorkoutElement;

import java.util.EnumSet;
import java.util.Set;

/** Mutable accumulator for one leaf block while its clauses are parsed. */
final class LeafDraft {

    BlockType type;
    Integer durationSeconds;
    Integer distanceMeters;
    Integer intensityTarget;
    Integer intensityStart;
    Integer intensityEnd;
    Integer cadenceTarget;
    String zoneTarget;
    StrokeType strokeType;
    final Set<SwimEquipment> equipment = EnumSet.noneOf(SwimEquipment.class);
    Integer sendOffSeconds;
    TransitionType transitionType;
    String label;
    String description;

    WorkoutElement toElement() {
        return new WorkoutElement(null, null, null, null,
                type, durationSeconds, distanceMeters, label != null ? label : defaultLabel(), description,
                intensityTarget, intensityStart, intensityEnd, cadenceTarget,
                zoneTarget, null, strokeType, equipment.isEmpty() ? null : Set.copyOf(equipment),
                sendOffSeconds, transitionType);
    }

    private String defaultLabel() {
        String target = zoneTarget != null ? zoneTarget
                : intensityTarget != null ? intensityTarget + "%" : null;
        String base = switch (type) {
            case WARMUP -> "Warm-Up";
            case COOLDOWN -> "Cool-Down";
            case PAUSE -> "Recovery";
            case FREE -> "Free";
            case TRANSITION -> "Transition" + (transitionType != null ? " " + transitionType.name() : "");
            case RAMP -> "Ramp " + intensityStart + "→" + intensityEnd + "%";
            case INTERVAL -> "Interval";
            case STEADY -> "Steady";
        };
        // Default labels stay generic (the stroke has its own field) so editors can tell them from
        // a label the user wrote in quotes.
        if (type == BlockType.RAMP || type == BlockType.PAUSE || type == BlockType.FREE
                || type == BlockType.TRANSITION || target == null) {
            return base;
        }
        return base + " " + target;
    }
}
