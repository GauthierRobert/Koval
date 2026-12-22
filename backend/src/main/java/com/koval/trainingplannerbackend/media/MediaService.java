package com.koval.trainingplannerbackend.media;

import com.google.cloud.storage.Blob;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.media.dto.ConfirmUploadResponse;
import com.koval.trainingplannerbackend.media.dto.MediaResponse;
import com.koval.trainingplannerbackend.media.dto.MediaVariantResponse;
import com.koval.trainingplannerbackend.media.dto.RequestUploadUrlRequest;
import com.koval.trainingplannerbackend.media.dto.RequestUploadUrlResponse;
import com.koval.trainingplannerbackend.club.membership.ClubAuthorizationService;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Higher-level operations on Media: issue upload URLs, validate/confirm uploads,
 * issue read URLs, delete. Authorisation against the user is performed here;
 * callers pass the acting userId.
 */
@Service
public class MediaService {

    private static final java.util.regex.Pattern SAFE_PATH_SEGMENT =
            java.util.regex.Pattern.compile("[A-Za-z0-9_-]{1,64}");

    private static final Map<String, String> MIME_TO_EXTENSION = Map.ofEntries(
            Map.entry("image/jpeg", "jpg"),
            Map.entry("image/png", "png"),
            Map.entry("image/webp", "webp"),
            Map.entry("image/heic", "heic"),
            Map.entry("image/gif", "gif"),
            Map.entry("application/pdf", "pdf"),
            Map.entry("application/msword", "doc"),
            Map.entry("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
            Map.entry("application/vnd.ms-excel", "xls"),
            Map.entry("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"),
            Map.entry("application/vnd.ms-powerpoint", "ppt"),
            Map.entry("application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx"),
            Map.entry("text/plain", "txt"),
            Map.entry("text/csv", "csv")
    );

    private final MediaRepository mediaRepository;
    private final MediaStorageService storage;
    private final MediaProcessingService processingService;
    private final ClubAuthorizationService clubAuthorizationService;

    public MediaService(MediaRepository mediaRepository,
                        MediaStorageService storage,
                        MediaProcessingService processingService,
                        ClubAuthorizationService clubAuthorizationService) {
        this.mediaRepository = mediaRepository;
        this.storage = storage;
        this.processingService = processingService;
        this.clubAuthorizationService = clubAuthorizationService;
    }

    public RequestUploadUrlResponse requestUploadUrl(String userId, RequestUploadUrlRequest req) {
        if (req == null || req.purpose() == null) {
            throw new IllegalArgumentException("purpose is required");
        }
        validateContentType(req.contentType());
        validateSize(req.sizeBytes());
        if (req.clubId() != null && !req.clubId().isBlank()) {
            if (!SAFE_PATH_SEGMENT.matcher(req.clubId()).matches()) {
                // clubId becomes part of the storage object name — never allow path separators or dots.
                throw new IllegalArgumentException("Invalid clubId");
            }
            // Media is stored under (and tagged with) the club: only its active members may upload there.
            clubAuthorizationService.requireActiveMember(userId, req.clubId());
        }

        String mediaId = UUID.randomUUID().toString();
        String objectName = buildObjectName(req.purpose(), req.clubId(), userId, mediaId, req.contentType());

        String url = storage.signedUploadUrl(objectName, req.contentType(), req.sizeBytes()).toString();
        LocalDateTime expiresAt = LocalDateTime.now().plus(storage.getProperties().getSignedUrlUploadTtl());

        Media media = new Media();
        media.setId(mediaId);
        media.setOwnerId(userId);
        media.setClubId(req.clubId());
        media.setPurpose(req.purpose());
        media.setObjectName(objectName);
        media.setContentType(req.contentType());
        media.setOriginalFileName(sanitizeFileName(req.originalFileName()));
        media.setSizeBytes(req.sizeBytes());
        media.setConfirmed(false);
        media.setCreatedAt(LocalDateTime.now());
        mediaRepository.save(media);

        return new RequestUploadUrlResponse(mediaId, objectName, url, req.contentType(), expiresAt);
    }

    public ConfirmUploadResponse confirmUpload(String userId, String mediaId) {
        Media media = mediaRepository.findById(mediaId)
                .orElseThrow(() -> new ResourceNotFoundException("Media not found"));
        if (!media.getOwnerId().equals(userId)) {
            throw new ForbiddenOperationException("Only the uploader can confirm this media");
        }
        if (Boolean.TRUE.equals(media.getConfirmed())) {
            return new ConfirmUploadResponse(media.getId(), true,
                    media.getSizeBytes(), media.getWidth(), media.getHeight(),
                    media.getProcessingStatus(), media.getBlurHash());
        }

        Blob blob = storage.getBlob(media.getObjectName())
                .orElseThrow(() -> new IllegalStateException(
                        "Object not found in GCS yet. Upload may not have completed."));

        long actualSize = blob.getSize() != null ? blob.getSize() : 0L;
        if (actualSize > storage.getProperties().getMaxUploadSizeBytes()) {
            storage.deleteObject(media.getObjectName());
            mediaRepository.delete(media);
            throw new IllegalArgumentException(
                    "Uploaded file exceeds maximum size " + storage.getProperties().getMaxUploadSizeBytes());
        }
        media.setSizeBytes(actualSize);
        media.setConfirmed(true);
        media.setConfirmedAt(LocalDateTime.now());
        media.setProcessingStatus(MediaProcessingStatus.PENDING);
        mediaRepository.save(media);

        // Run the optimisation pipeline off-thread (variants, BlurHash, dimensions).
        // The pipeline updates the Media doc to READY/FAILED when finished; the client
        // sees PENDING in this response and polls (or subscribes) for the final state.
        // The pipeline downloads the original itself, so this request never buffers the file.
        processingService.processAsync(media.getId());

        return new ConfirmUploadResponse(
                media.getId(), true, media.getSizeBytes(),
                media.getWidth(), media.getHeight(),
                media.getProcessingStatus(), media.getBlurHash());
    }

    public MediaResponse getReadResponse(String mediaId) {
        Media media = mediaRepository.findById(mediaId)
                .orElseThrow(() -> new ResourceNotFoundException("Media not found"));
        if (!Boolean.TRUE.equals(media.getConfirmed())) {
            throw new IllegalStateException("Media not confirmed yet");
        }
        return buildMediaResponse(media);
    }

    public MediaResponse buildMediaResponse(Media media) {
        String originalUrl = storage.signedReadUrl(media.getObjectName()).toString();
        LocalDateTime expiresAt = LocalDateTime.now().plus(storage.signedReadUrlMinValidity());

        Map<String, MediaVariantResponse> variantUrls = new LinkedHashMap<>();
        if (media.getVariants() != null) {
            for (MediaVariant variant : media.getVariants()) {
                String url = storage.signedReadUrl(variant.objectName()).toString();
                variantUrls.put(variant.label(), new MediaVariantResponse(
                        url, variant.contentType(), variant.width(), variant.height(), variant.sizeBytes()));
            }
        }
        return new MediaResponse(
                media.getId(),
                media.getPurpose(),
                media.getContentType(),
                media.getOriginalFileName(),
                media.getSizeBytes(),
                media.getWidth(),
                media.getHeight(),
                media.getBlurHash(),
                media.getProcessingStatus(),
                originalUrl,
                variantUrls,
                expiresAt);
    }

    public void delete(String userId, String mediaId, boolean adminOverride) {
        Media media = mediaRepository.findById(mediaId)
                .orElseThrow(() -> new ResourceNotFoundException("Media not found"));
        if (!adminOverride && !media.getOwnerId().equals(userId)) {
            throw new ForbiddenOperationException("Only the owner can delete this media");
        }
        storage.deleteObject(media.getObjectName());
        mediaRepository.delete(media);
    }

    public Optional<Media> findById(String mediaId) {
        return mediaRepository.findById(mediaId);
    }

    /** Batch lookup keyed by id; missing ids are simply absent from the map. */
    public Map<String, Media> findAllById(Collection<String> mediaIds) {
        if (mediaIds == null || mediaIds.isEmpty()) return Map.of();
        Map<String, Media> byId = new HashMap<>();
        mediaRepository.findAllById(mediaIds).forEach(m -> byId.put(m.getId(), m));
        return byId;
    }

    /**
     * Verify that the given {@code mediaIds} were uploaded by {@code userId}, are
     * confirmed, and have the expected purpose. Used by feature services (gazette
     * posts, feed enrichments) before persisting references.
     */
    public void requireOwnedAndConfirmed(String userId, Iterable<String> mediaIds, MediaPurpose expectedPurpose) {
        List<String> ids = new ArrayList<>();
        mediaIds.forEach(ids::add);
        if (ids.isEmpty()) {
            return;
        }
        // One query for all ids; checks still run in the caller's order, so the first
        // failing id (and its message) is the same as when each id was loaded in turn.
        Map<String, Media> byId = findAllById(ids.stream().filter(Objects::nonNull).distinct().toList());
        for (String mediaId : ids) {
            Media m = mediaId == null
                    ? mediaRepository.findById(mediaId).orElse(null) // throws the repository's null-id error
                    : byId.get(mediaId);
            if (m == null) {
                throw new ResourceNotFoundException("Media not found: " + mediaId);
            }
            if (!m.getOwnerId().equals(userId)) {
                throw new ForbiddenOperationException("Media " + mediaId + " not owned by user");
            }
            if (!Boolean.TRUE.equals(m.getConfirmed())) {
                throw new IllegalStateException("Media " + mediaId + " not confirmed");
            }
            if (m.getPurpose() != expectedPurpose) {
                throw new IllegalStateException(
                        "Media " + mediaId + " purpose mismatch: expected " + expectedPurpose);
            }
        }
    }

    private void validateContentType(String contentType) {
        if (contentType == null || contentType.isBlank()) {
            throw new IllegalArgumentException("contentType is required");
        }
        if (!storage.getProperties().getAllowedContentTypes().contains(contentType)) {
            throw new IllegalArgumentException("Unsupported contentType: " + contentType);
        }
    }

    private void validateSize(long sizeBytes) {
        if (sizeBytes <= 0) {
            throw new IllegalArgumentException("sizeBytes must be positive");
        }
        if (sizeBytes > storage.getProperties().getMaxUploadSizeBytes()) {
            throw new IllegalArgumentException("File exceeds maximum size of "
                    + storage.getProperties().getMaxUploadSizeBytes() + " bytes");
        }
    }

    private String buildObjectName(MediaPurpose purpose, String clubId, String userId,
                                   String mediaId, String contentType) {
        String scope = clubId != null && !clubId.isBlank() ? clubId : userId;
        String yearMonth = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy/MM"));
        String ext = MIME_TO_EXTENSION.getOrDefault(contentType, "bin");
        return purposeFolder(purpose) + "/" + scope + "/" + yearMonth + "/" + mediaId + "." + ext;
    }

    private String purposeFolder(MediaPurpose purpose) {
        return switch (purpose) {
            case GAZETTE_POST -> "gazette-post";
            case FEED_POST_ENRICHMENT -> "feed-post";
            case ANNOUNCEMENT_ATTACHMENT -> "announcement-attachment";
            case AVATAR -> "avatar";
        };
    }

    /**
     * Strip path separators, control chars, and trim length so we never persist
     * an attacker-controlled file name that could mislead the UI when shown in
     * a download link or rendered as plain text.
     */
    private static String sanitizeFileName(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return null;
        // Drop any directory components.
        int lastSep = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
        if (lastSep >= 0) trimmed = trimmed.substring(lastSep + 1);
        // Strip control chars.
        StringBuilder sb = new StringBuilder(trimmed.length());
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            if (c >= 0x20 && c != 0x7F) sb.append(c);
        }
        String cleaned = sb.toString();
        if (cleaned.length() > 200) cleaned = cleaned.substring(0, 200);
        return cleaned.isEmpty() ? null : cleaned;
    }
}
