package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.auth.UserRole;
import com.koval.trainingplannerbackend.config.audit.AuditLog;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.group.Group;
import com.koval.trainingplannerbackend.training.group.GroupService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Bulk athlete invitation from CSV files. Expected columns:
 * email, firstName?, lastName?, groupName?
 * Header row is optional (auto-detected if first row's first cell equals "email").
 *
 * <p>Importing never grants the coach access to an athlete. For every target group an
 * invite code is generated; athletes with an existing account get an in-app notification
 * carrying that code and join only once they redeem it (the same consent path as a shared
 * invite code). Every valid row reports the same {@code INVITED} status whether or not the
 * email belongs to a Koval account, so the endpoint cannot be used to probe for accounts.
 */
@Service
public class AthleteImportService {

    private static final Logger log = LoggerFactory.getLogger(AthleteImportService.class);
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$");
    private static final String DEFAULT_GROUP = "Imported";
    private static final int INVITE_VALIDITY_DAYS = 30;
    static final String STATUS_INVITED = "INVITED";
    static final String STATUS_INVALID_EMAIL = "INVALID_EMAIL";

    private final UserRepository userRepository;
    private final GroupService groupService;
    private final CoachInviteService coachInviteService;
    private final NotificationService notificationService;

    public AthleteImportService(UserRepository userRepository, GroupService groupService,
                                CoachInviteService coachInviteService,
                                NotificationService notificationService) {
        this.userRepository = userRepository;
        this.groupService = groupService;
        this.coachInviteService = coachInviteService;
        this.notificationService = notificationService;
    }

    public record ImportRowError(int row, String email, String reason) {}

    /** Per-row outcome: {@code INVITED} or {@code INVALID_EMAIL}. */
    public record ImportRowStatus(int row, String email, String status) {}

    /** Invite code generated for one target group; share it with athletes who have no account yet. */
    public record GroupInvite(String groupId, String groupName, String code, LocalDateTime expiresAt) {}

    /**
     * Result of a CSV import.
     *
     * @param added always 0 — kept for backward compatibility. Athletes join a group only
     *              once they redeem the invite code.
     */
    public record ImportResult(int processed, int added, int invited, int skipped,
                               List<ImportRowError> errors, List<ImportRowStatus> rows,
                               List<GroupInvite> inviteCodes) {}

    private record PendingInvite(int row, String email, String groupName) {}

    @AuditLog(action = "IMPORT_ATHLETES")
    public ImportResult importFromCsv(MultipartFile file, String coachId) {
        User coach = userRepository.findById(coachId)
                .orElseThrow(() -> new ResourceNotFoundException("User", coachId));
        if (coach.getRole() != UserRole.COACH) {
            throw new ForbiddenOperationException("Only coaches can import athletes");
        }

        List<ImportRowError> errors = new ArrayList<>();
        List<ImportRowStatus> rows = new ArrayList<>();
        List<PendingInvite> pending = new ArrayList<>();
        int processed = 0;

        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            int rowNum = 0;
            while ((line = reader.readLine()) != null) {
                rowNum++;
                // Strip UTF-8 BOM on first line
                if (rowNum == 1 && line.startsWith("﻿")) {
                    line = line.substring(1);
                }
                if (line.isBlank()) continue;

                List<String> cells = parseCsvLine(line);
                if (cells.isEmpty()) continue;

                // Auto-detect header
                if (rowNum == 1 && "email".equalsIgnoreCase(cells.get(0).trim())) {
                    continue;
                }

                processed++;
                String email = cells.get(0).trim().toLowerCase();
                String groupName = cells.size() >= 4 ? cells.get(3).trim() : "";

                if (!EMAIL_PATTERN.matcher(email).matches()) {
                    errors.add(new ImportRowError(rowNum, email, "Invalid email format"));
                    rows.add(new ImportRowStatus(rowNum, email, STATUS_INVALID_EMAIL));
                    continue;
                }
                pending.add(new PendingInvite(rowNum, email, groupName.isBlank() ? DEFAULT_GROUP : groupName));
                rows.add(new ImportRowStatus(rowNum, email, STATUS_INVITED));
            }
        } catch (IOException e) {
            log.warn("Failed to read athlete CSV for coach {}", coachId, e);
            throw new ValidationException("Unable to read the CSV file");
        }

        Map<String, GroupInvite> invitesByGroup = new LinkedHashMap<>();
        LocalDateTime expiresAt = LocalDateTime.now().plusDays(INVITE_VALIDITY_DAYS);
        // Existing accounts for all rows in one query (exact, already lower-cased emails).
        Map<String, List<User>> usersByEmail = pending.isEmpty() ? Map.of()
                : userRepository.findIdsByEmailIn(pending.stream().map(PendingInvite::email).distinct().toList())
                        .stream().collect(Collectors.groupingBy(User::getEmail));
        for (PendingInvite p : pending) {
            GroupInvite invite = invitesByGroup.computeIfAbsent(p.groupName(),
                    name -> createGroupInvite(coachId, name, pending, expiresAt));
            List<User> matches = usersByEmail.getOrDefault(p.email(), List.of());
            // Several accounts share the email: findByEmail fails on them, as it always did.
            Optional<User> user = matches.size() > 1
                    ? userRepository.findByEmail(p.email())
                    : matches.stream().findFirst();
            user.filter(u -> !coachId.equals(u.getId()))
                    .ifPresent(athlete -> notifyInvitation(athlete, coach, invite));
        }

        int invited = pending.size();
        int skipped = processed - invited;
        log.info("Athlete CSV invite for coach {}: processed={}, invited={}, skipped={}, groups={}",
                coachId, processed, invited, skipped, invitesByGroup.size());
        return new ImportResult(processed, 0, invited, skipped, errors, rows,
                new ArrayList<>(invitesByGroup.values()));
    }

    private GroupInvite createGroupInvite(String coachId, String groupName,
                                          List<PendingInvite> pending, LocalDateTime expiresAt) {
        Group group = groupService.getOrCreateGroup(groupName, coachId, 0);
        int uses = (int) pending.stream().filter(p -> p.groupName().equals(groupName)).count();
        InviteCode code = coachInviteService.generateInviteCode(
                coachId, List.of(group.getId()), uses, expiresAt, null);
        return new GroupInvite(group.getId(), group.getName(), code.getCode(), code.getExpiresAt());
    }

    private void notifyInvitation(User athlete, User coach, GroupInvite invite) {
        String coachName = Optional.ofNullable(coach.getDisplayName())
                .filter(n -> !n.isBlank()).orElse("A coach");
        try {
            notificationService.sendToUser(athlete.getId(),
                    "Coach invitation",
                    coachName + " invited you to join their team. Redeem code " + invite.code()
                            + " in Koval to accept.",
                    Map.of("type", "COACH_INVITE",
                            "coachId", coach.getId(),
                            "inviteCode", invite.code()));
        } catch (RuntimeException e) {
            // A delivery failure must not change the row status reported to the coach.
            log.warn("Failed to send coach invitation notification to user {}", athlete.getId(), e);
        }
    }

    /**
     * RFC 4180 minimal CSV line parser. Handles quoted fields with embedded commas
     * and escaped quotes ("").
     */
    private List<String> parseCsvLine(String line) {
        List<String> cells = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (inQuotes) {
                if (c == '"') {
                    if (i + 1 < line.length() && line.charAt(i + 1) == '"') {
                        current.append('"');
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    current.append(c);
                }
            } else {
                if (c == ',') {
                    cells.add(current.toString());
                    current.setLength(0);
                } else if (c == '"' && current.length() == 0) {
                    inQuotes = true;
                } else {
                    current.append(c);
                }
            }
        }
        cells.add(current.toString());
        return cells;
    }
}
