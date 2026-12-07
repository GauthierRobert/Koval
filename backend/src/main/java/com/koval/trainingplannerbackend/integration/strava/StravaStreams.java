package com.koval.trainingplannerbackend.integration.strava;

import com.fasterxml.jackson.core.JsonFactory;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;

import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * Per-second Strava streams held in primitive arrays (a long ride is tens of thousands of samples
 * per stream; boxed lists cost several times the memory). A stream Strava did not return is
 * {@code null}. A missing sample ({@code null} in the response) reads as 0, as {@link FitFileBuilder}
 * always treated it, except in {@link #lat}/{@link #lng} where a missing or malformed
 * {@code [lat, lng]} pair is {@link Double#NaN}, written as the FIT "invalid" position.
 *
 * <p>Integer streams keep exactly what {@code Number.intValue()} gave on the boxed values
 * (decimals truncated toward zero, longs narrowed), double streams what {@code doubleValue()} gave.
 */
public record StravaStreams(int[] time, int[] watts, int[] heartrate, int[] cadence,
                            double[] velocitySmooth, double[] distance, double[] altitude,
                            double[] lat, double[] lng) {

    private static final JsonFactory JSON = new JsonFactory();

    /** No stream at all (no {@code time} stream: nothing to build a FIT from). */
    public static StravaStreams empty() {
        return new StravaStreams(null, null, null, null, null, null, null, null, null);
    }

    /**
     * Reads a {@code /activities/{id}/streams?key_by_type=true} response:
     * {@code {"time": {"data": [...]}, "watts": {"data": [...]}, "latlng": {"data": [[lat, lng], ...]}}}.
     * Anything that is not an object, and streams without a {@code data} array, are ignored.
     */
    public static StravaStreams parse(InputStream body) throws IOException {
        Builder b = new Builder();
        try (JsonParser p = JSON.createParser(body)) {
            if (p.nextToken() != JsonToken.START_OBJECT) return b.build();
            while (p.nextToken() == JsonToken.FIELD_NAME) {
                String type = p.currentName();
                if (p.nextToken() != JsonToken.START_OBJECT) {
                    p.skipChildren();
                    continue;
                }
                readStream(p, type, b);
            }
        }
        return b.build();
    }

    /** Reads one stream object ({@code {"data": [...], ...}}); the parser is on its START_OBJECT. */
    private static void readStream(JsonParser p, String type, Builder b) throws IOException {
        while (p.nextToken() == JsonToken.FIELD_NAME) {
            String field = p.currentName();
            JsonToken value = p.nextToken();
            if (!"data".equals(field) || value != JsonToken.START_ARRAY) {
                p.skipChildren();
                continue;
            }
            switch (type) {
                case "time" -> b.time = readInts(p);
                case "watts" -> b.watts = readInts(p);
                case "heartrate" -> b.heartrate = readInts(p);
                case "cadence" -> b.cadence = readInts(p);
                case "velocity_smooth" -> b.velocitySmooth = readDoubles(p);
                case "distance" -> b.distance = readDoubles(p);
                case "altitude" -> b.altitude = readDoubles(p);
                case "latlng" -> readLatLng(p, b);
                default -> p.skipChildren();
            }
        }
    }

    private static int[] readInts(JsonParser p) throws IOException {
        int[] values = new int[256];
        int n = 0;
        JsonToken t;
        while ((t = p.nextToken()) != JsonToken.END_ARRAY) {
            if (n == values.length) values = Arrays.copyOf(values, n * 2);
            values[n++] = intValue(p, t);
        }
        return Arrays.copyOf(values, n);
    }

    private static double[] readDoubles(JsonParser p) throws IOException {
        double[] values = new double[256];
        int n = 0;
        JsonToken t;
        while ((t = p.nextToken()) != JsonToken.END_ARRAY) {
            if (n == values.length) values = Arrays.copyOf(values, n * 2);
            values[n++] = t.isNumeric() ? p.getDoubleValue() : skipNonNumber(p);
        }
        return Arrays.copyOf(values, n);
    }

    private static void readLatLng(JsonParser p, Builder b) throws IOException {
        double[] lat = new double[256];
        double[] lng = new double[256];
        int n = 0;
        JsonToken t;
        while ((t = p.nextToken()) != JsonToken.END_ARRAY) {
            if (n == lat.length) {
                lat = Arrays.copyOf(lat, n * 2);
                lng = Arrays.copyOf(lng, n * 2);
            }
            lat[n] = Double.NaN;
            lng[n] = Double.NaN;
            if (t == JsonToken.START_ARRAY) {
                // Only a pair of two numbers is a position; anything else is a missing sample.
                double first = Double.NaN;
                double second = Double.NaN;
                int size = 0;
                boolean numbers = true;
                JsonToken e;
                while ((e = p.nextToken()) != JsonToken.END_ARRAY) {
                    if (e.isNumeric()) {
                        if (size == 0) first = p.getDoubleValue();
                        else if (size == 1) second = p.getDoubleValue();
                    } else {
                        numbers = false;
                        p.skipChildren();
                    }
                    size++;
                }
                if (size == 2 && numbers) {
                    lat[n] = first;
                    lng[n] = second;
                }
            } else {
                p.skipChildren();
            }
            n++;
        }
        b.lat = Arrays.copyOf(lat, n);
        b.lng = Arrays.copyOf(lng, n);
    }

    /** {@code Number.intValue()} of the value Jackson would have boxed for this token; 0 for null. */
    private static int intValue(JsonParser p, JsonToken t) throws IOException {
        if (t == JsonToken.VALUE_NUMBER_INT) {
            return switch (p.getNumberType()) {
                case INT -> p.getIntValue();
                case LONG -> (int) p.getLongValue();
                default -> p.getBigIntegerValue().intValue();
            };
        }
        if (t == JsonToken.VALUE_NUMBER_FLOAT) return (int) p.getDoubleValue();
        return (int) skipNonNumber(p);
    }

    /** A null (or any non-number) sample: skipped, read as 0. */
    private static double skipNonNumber(JsonParser p) throws IOException {
        p.skipChildren();
        return 0;
    }

    /**
     * Converts boxed streams keyed by Strava type ("time", "watts", "heartrate", "cadence",
     * "velocity_smooth", "distance", "altitude", and the latlng pairs already split into "lat"
     * and "lng" lists with {@code null} for a missing pair).
     */
    public static StravaStreams fromLists(Map<String, List<? extends Number>> streams) {
        List<? extends Number> time = streams.get("time");
        int[] timeValues = null;
        if (time != null) {
            timeValues = new int[time.size()];
            for (int i = 0; i < timeValues.length; i++) timeValues[i] = time.get(i).intValue();
        }
        return new StravaStreams(timeValues,
                ints(streams.get("watts")), ints(streams.get("heartrate")), ints(streams.get("cadence")),
                doubles(streams.get("velocity_smooth"), 0), doubles(streams.get("distance"), 0),
                doubles(streams.get("altitude"), 0),
                doubles(streams.get("lat"), Double.NaN), doubles(streams.get("lng"), Double.NaN));
    }

    private static int[] ints(List<? extends Number> list) {
        if (list == null) return null;
        int[] values = new int[list.size()];
        for (int i = 0; i < values.length; i++) {
            Number v = list.get(i);
            values[i] = v != null ? v.intValue() : 0;
        }
        return values;
    }

    private static double[] doubles(List<? extends Number> list, double missing) {
        if (list == null) return null;
        double[] values = new double[list.size()];
        for (int i = 0; i < values.length; i++) {
            Number v = list.get(i);
            values[i] = v != null ? v.doubleValue() : missing;
        }
        return values;
    }

    private static final class Builder {
        int[] time;
        int[] watts;
        int[] heartrate;
        int[] cadence;
        double[] velocitySmooth;
        double[] distance;
        double[] altitude;
        double[] lat;
        double[] lng;

        StravaStreams build() {
            return new StravaStreams(time, watts, heartrate, cadence, velocitySmooth, distance, altitude, lat, lng);
        }
    }
}
