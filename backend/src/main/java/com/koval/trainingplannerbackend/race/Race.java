package com.koval.trainingplannerbackend.race;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.NotBlank;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Getter
@Setter
@Document(collection = "races")
public class Race {

    @Id
    private String id;

    @NotBlank
    @Indexed
    private String title;

    private String sport;        // CYCLING | RUNNING | SWIMMING | TRIATHLON | OTHER
    private String location;
    private String country;
    private String region;
    private String distance;     // display string e.g. "140.6 miles" or "1.5km / 40km / 10km"
    @Indexed
    private DistanceCategory distanceCategory; // structured filter key — see DistanceCategory

    private Double swimDistanceM;
    private Double bikeDistanceM;
    private Double runDistanceM;
    private Integer elevationGainM;

    private String description;
    private String website;
    @Indexed
    private String scheduledDate; // YYYY-MM-DD

    // Start location (WGS84), used to place the race on the catalog map. Null until known:
    // set by the catalog import, AI completion, or geocoded from location + country.
    private Double latitude;
    private Double longitude;

    // Raw GPX stored as binary (typically 50-500KB each)
    @JsonIgnore
    private byte[] swimGpx;
    @JsonIgnore
    private byte[] bikeGpx;
    @JsonIgnore
    private byte[] runGpx;

    // Mirrors of "the GPX field is set", so list queries can project the blobs away and still
    // report which courses exist. Maintained by RaceService.uploadGpx/deleteGpx.
    private Boolean hasSwimGpx;
    private Boolean hasBikeGpx;
    private Boolean hasRunGpx;

    public boolean swimGpxPresent() { return swimGpx != null || Boolean.TRUE.equals(hasSwimGpx); }
    public boolean bikeGpxPresent() { return bikeGpx != null || Boolean.TRUE.equals(hasBikeGpx); }
    public boolean runGpxPresent() { return runGpx != null || Boolean.TRUE.equals(hasRunGpx); }

    // Number of loops for each GPX (1 = single loop / full course, >1 = GPX is one lap repeated N times)
    private Integer swimGpxLoops;
    private Integer bikeGpxLoops;
    private Integer runGpxLoops;

    private String createdBy;    // userId
    private LocalDateTime createdAt;
    private Boolean verified;

    /** Stable key of a race imported from the bundled catalog ({@link RaceCatalogImport}); null otherwise. */
    @Indexed(sparse = true)
    private String catalogKey;
}
