package com.koval.trainingplannerbackend.training.zone;

import com.koval.trainingplannerbackend.auth.SecurityUtils;
import com.koval.trainingplannerbackend.auth.UserRole;
import com.koval.trainingplannerbackend.auth.UserService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** REST API for training zone system management (coach CRUD, athlete/club discovery). */
@RestController
@RequestMapping("/api/zones")
public class ZoneSystemController {

    private final ZoneSystemService zoneSystemService;
    private final UserService userService;

    public ZoneSystemController(ZoneSystemService zoneSystemService, UserService userService) {
        this.zoneSystemService = zoneSystemService;
        this.userService = userService;
    }

    // --- Coach Endpoints ---

    /** Creates a new zone system (coach-only). Forces the coachId to the authenticated user. */
    @PostMapping("/coach")
    public ResponseEntity<ZoneSystem> createZoneSystem(@RequestBody ZoneSystem zoneSystem) {
        String userId = SecurityUtils.getCurrentUserId();
        if (userService.getUserById(userId).getRole() != UserRole.COACH) {
            return ResponseEntity.status(403).build();
        }
        zoneSystem.setCoachId(userId);
        return ResponseEntity.ok(zoneSystemService.createZoneSystem(zoneSystem));
    }

    /** Updates an existing zone system owned by the authenticated coach. */
    @PutMapping("/coach/{id}")
    public ResponseEntity<ZoneSystem> updateZoneSystem(@PathVariable String id, @RequestBody ZoneSystem updates) {
        String userId = SecurityUtils.getCurrentUserId();
        updates.setCoachId(userId);
        return ResponseEntity.ok(zoneSystemService.updateZoneSystem(id, updates));
    }

    /** Deletes a zone system owned by the authenticated coach. */
    @DeleteMapping("/coach/{id}")
    public ResponseEntity<Void> deleteZoneSystem(@PathVariable String id) {
        String userId = SecurityUtils.getCurrentUserId();
        zoneSystemService.deleteZoneSystem(id, userId);
        return ResponseEntity.noContent().build();
    }

    /** Lists all zone systems created by the authenticated coach. */
    @GetMapping("/coach")
    public ResponseEntity<List<ZoneSystem>> getCoachZoneSystems() {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(zoneSystemService.getZoneSystemsForCoach(userId));
    }

    /** Searches for a zone system by name among those owned by the authenticated coach. */
    @GetMapping("/coach/search")
    public ResponseEntity<ZoneSystem> getCoachZoneSystemsByName(@RequestParam String name) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(zoneSystemService.getZoneSystemsForCoach(userId, name));
    }

    /** Sets or unsets a zone system as the default for its sport (un-defaults the previous one if needed). */
    @PutMapping("/coach/{id}/default")
    public ResponseEntity<ZoneSystem> setDefaultForSport(@PathVariable String id,
                                                          @RequestParam boolean value) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(zoneSystemService.setDefaultForSport(id, userId, value));
    }

    /** Returns all zone systems accessible to the user: their own, their coaches', and their club coaches'. */
    @GetMapping("/my-zones")
    public ResponseEntity<List<ZoneSystem>> getMyZoneSystems() {
        return ResponseEntity.ok(zoneSystemService.getAccessibleZoneSystems(SecurityUtils.getCurrentUserId()));
    }

    /** Retrieves a single zone system by ID (with access control). */
    @GetMapping("/{id}")
    public ResponseEntity<ZoneSystem> getZoneSystem(@PathVariable String id) {
        String userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(zoneSystemService.getZoneSystemWithAccess(id, userId));
    }
}
