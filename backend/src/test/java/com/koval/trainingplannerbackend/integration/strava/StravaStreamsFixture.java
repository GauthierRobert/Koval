package com.koval.trainingplannerbackend.integration.strava;

import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * A Strava streams response (key_by_type=true) with the awkward cases: null samples, decimals in
 * integer streams, a long, a short stream, a pause gap in time, missing/malformed/out-of-range
 * latlng pairs. {@link #legacyStreams} reproduces how streams were read before they were parsed
 * into arrays (a Jackson {@code Map} with boxed numbers, latlng split into "lat"/"lng" lists with
 * nulls for missing pairs).
 */
final class StravaStreamsFixture {

    static final String JSON = """
            {
              "time": {"data": [0, 1, 2, 3, 4, 5, 30, 31, 32, 33], "series_type": "time"},
              "watts": {"data": [200, null, 215.9, 230, -5, 250, 260, 270, 3000000000, 280]},
              "heartrate": {"data": [120, 121, null, 123.7, 124, 125, 126, 127, 128, 129]},
              "cadence": {"data": [80, 81, 82, 83, 84, 85, 86, 87, 88]},
              "velocity_smooth": {"data": [5, 5.25, null, 6.123456, 6.5, 7, 7.25, 7.5, 7.75, 8]},
              "distance": {"data": [0, 5.2, 10.49, 16.6, 23, 30.0001, 40, 47.5, 55, 63.25]},
              "altitude": {"data": [10.1, 10.2, null, -501, 11.4, 12, 12.5, 13, 13.5, 14]},
              "latlng": {"data": [[50.8503, 4.3517], [50.8504, 4.3519], null, [50.85], [200.0, 4.36],
                                  [50.8507, "x"], [-33.5, -70.25], [50.8509, 4.3525], [89.999999, 179.9999999]]},
              "moving": {"data": [true, true, false]}
            }
            """;

    /** The same response without the latlng stream (an indoor ride). */
    static final String JSON_WITHOUT_GPS = JSON.replaceAll("(?s)\\s*\"latlng\": \\{.*?]]},", "");

    private StravaStreamsFixture() {}

    @SuppressWarnings("unchecked")
    static Map<String, List<? extends Number>> legacyStreams(ObjectMapper mapper, String json) throws Exception {
        Map<String, Object> body = mapper.readValue(json, Map.class);
        Map<String, List<? extends Number>> result = new HashMap<>();
        for (Map.Entry<String, Object> entry : body.entrySet()) {
            if (entry.getValue() instanceof Map<?, ?> streamObj) {
                Object data = ((Map<String, Object>) streamObj).get("data");
                if (data instanceof List<?> list) {
                    if ("latlng".equals(entry.getKey())) {
                        List<Double> lat = new ArrayList<>(list.size());
                        List<Double> lng = new ArrayList<>(list.size());
                        for (Object pair : list) {
                            if (pair instanceof List<?> p && p.size() == 2
                                    && p.get(0) instanceof Number latVal && p.get(1) instanceof Number lngVal) {
                                lat.add(latVal.doubleValue());
                                lng.add(lngVal.doubleValue());
                            } else {
                                lat.add(null);
                                lng.add(null);
                            }
                        }
                        result.put("lat", lat);
                        result.put("lng", lng);
                    } else {
                        result.put(entry.getKey(), (List<? extends Number>) list);
                    }
                }
            }
        }
        return result;
    }
}
