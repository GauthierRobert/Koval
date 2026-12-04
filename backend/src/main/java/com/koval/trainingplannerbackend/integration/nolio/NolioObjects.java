package com.koval.trainingplannerbackend.integration.nolio;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.LinkedHashSet;
import java.util.Set;

/** Field readers for Nolio API v2 objects, tolerant to absent and {@code null} values. */
public final class NolioObjects {

    private NolioObjects() {
    }

    /**
     * Ids ({@code usr_...}) of the users an object belongs to: {@code user} on realized
     * events, {@code athletes} (ids or objects) on planned ones.
     */
    public static Set<String> userIds(JsonNode object) {
        Set<String> ids = new LinkedHashSet<>();
        addId(ids, object.path("user"));
        addId(ids, object.path("athlete"));
        JsonNode athletes = object.path("athletes");
        if (athletes.isArray()) athletes.forEach(a -> addId(ids, a));
        return ids;
    }

    private static void addId(Set<String> ids, JsonNode node) {
        String id = node.isObject() ? node.path("id").asText(null) : node.isTextual() ? node.asText() : null;
        if (id != null && !id.isBlank()) ids.add(id);
    }

    /** A sport reference: {@code "spt_..."} or an object carrying it. */
    public static String sportId(JsonNode object) {
        JsonNode sport = object.path("sport");
        if (sport.isObject()) return sport.path("id").asText(null);
        return sport.isTextual() ? sport.asText() : null;
    }

    /** A v2 quantity {@code {"value": 3600, "unit": "s"}} converted to seconds; null when absent. */
    public static Double seconds(JsonNode quantity) {
        Double value = value(quantity);
        if (value == null) return null;
        return switch (unit(quantity, "s")) {
            case "min" -> value * 60;
            case "h" -> value * 3600;
            default -> value;
        };
    }

    /** A v2 distance quantity converted to meters (read unit is km); null when absent. */
    public static Double meters(JsonNode quantity) {
        Double value = value(quantity);
        if (value == null) return null;
        return switch (unit(quantity, "km")) {
            case "m" -> value;
            case "mi" -> value * 1609.344;
            default -> value * 1000;
        };
    }

    /** A plain number or the {@code value} of a quantity object; null when absent. */
    public static Double value(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) return null;
        JsonNode value = node.isObject() ? node.path("value") : node;
        return value.isNumber() ? value.asDouble() : null;
    }

    private static String unit(JsonNode quantity, String defaultUnit) {
        return quantity.isObject() ? quantity.path("unit").asText(defaultUnit) : defaultUnit;
    }

    public static String text(JsonNode object, String field) {
        JsonNode node = object.path(field);
        return node.isTextual() && !node.asText().isBlank() ? node.asText() : null;
    }
}
