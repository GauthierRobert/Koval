package com.koval.trainingplannerbackend.media;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.google.cloud.storage.Blob;
import com.google.cloud.storage.BlobId;
import com.google.cloud.storage.BlobInfo;
import com.google.cloud.storage.HttpMethod;
import com.google.cloud.storage.Storage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.net.URL;
import java.nio.channels.Channels;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.TimeUnit;

/**
 * Thin façade over Google Cloud Storage. Issues V4 signed URLs for uploads and
 * downloads, and exposes a few existence/delete helpers.
 *
 * The {@link Storage} bean is only created when {@code storage.gcs.enabled=true},
 * so this service is auto-disabled in environments where GCS is not configured —
 * callers receive an {@link IllegalStateException} on use.
 */
@Service
public class MediaStorageService {

    private static final Logger log = LoggerFactory.getLogger(MediaStorageService.class);

    private final ObjectProvider<Storage> storageProvider;
    private final MediaStorageProperties properties;

    /**
     * Signed GET URLs by object name. Signing is CPU work with a local key and a remote IAM
     * signBlob call with impersonated credentials (Cloud Run), so a feed page with many photos
     * would otherwise pay one round trip per image variant on every load. Reusing the same URL
     * also lets browsers cache the image bytes.
     */
    private final Cache<String, URL> readUrlCache;

    public MediaStorageService(ObjectProvider<Storage> storageProvider,
                               MediaStorageProperties properties) {
        this.storageProvider = storageProvider;
        this.properties = properties;
        this.readUrlCache = Caffeine.newBuilder()
                .maximumSize(20_000)
                .expireAfterWrite(properties.getSignedUrlReadTtl().dividedBy(2))
                .build();
    }

    public boolean isEnabled() {
        return properties.isEnabled() && storageProvider.getIfAvailable() != null;
    }

    public MediaStorageProperties getProperties() {
        return properties;
    }

    /**
     * Issue a V4 signed URL the client can PUT the file to. The Content-Type is a
     * signed header, so the bucket rejects a different MIME type.
     *
     * <p>Size is NOT enforced by the signature: signing {@code x-goog-content-length-range}
     * would require every client (web and mobile) to send that exact header on the PUT, and
     * the bucket CORS policy to allow it — existing clients do not, so uploads would break.
     * The size limit is instead enforced when the upload is confirmed
     * ({@code MediaService.confirmUpload} deletes oversized objects), and unconfirmed objects
     * are purged by {@code MediaCleanupScheduler}.
     */
    public URL signedUploadUrl(String objectName, String contentType, long sizeBytes) {
        Storage storage = requireStorage();

        BlobInfo blobInfo = BlobInfo.newBuilder(BlobId.of(properties.getBucket(), objectName))
                .setContentType(contentType)
                .build();

        Map<String, String> extensionHeaders = new HashMap<>();
        extensionHeaders.put("Content-Type", contentType);

        try {
            return storage.signUrl(
                    blobInfo,
                    properties.getSignedUrlUploadTtl().toMinutes(),
                    TimeUnit.MINUTES,
                    Storage.SignUrlOption.httpMethod(HttpMethod.PUT),
                    Storage.SignUrlOption.withExtHeaders(extensionHeaders),
                    Storage.SignUrlOption.withV4Signature());
        } catch (IllegalStateException e) {
            throw signingMisconfigured(e);
        }
    }

    /**
     * Issue a V4 signed GET URL valid for the configured read TTL.
     */
    public URL signedReadUrl(String objectName) {
        return readUrlCache.get(objectName, this::signReadUrl);
    }

    /**
     * Lower bound on how long a URL returned by {@link #signedReadUrl} stays valid: URLs are
     * signed for the full read TTL and reused for half of it.
     */
    public Duration signedReadUrlMinValidity() {
        return properties.getSignedUrlReadTtl().dividedBy(2);
    }

    private URL signReadUrl(String objectName) {
        Storage storage = requireStorage();
        BlobInfo blobInfo = BlobInfo.newBuilder(BlobId.of(properties.getBucket(), objectName)).build();
        try {
            return storage.signUrl(
                    blobInfo,
                    properties.getSignedUrlReadTtl().toMinutes(),
                    TimeUnit.MINUTES,
                    Storage.SignUrlOption.httpMethod(HttpMethod.GET),
                    Storage.SignUrlOption.withV4Signature());
        } catch (IllegalStateException e) {
            throw signingMisconfigured(e);
        }
    }

    private IllegalStateException signingMisconfigured(IllegalStateException cause) {
        String msg = cause.getMessage() == null ? "" : cause.getMessage();
        if (msg.contains("Signing key") || msg.contains("signing key")) {
            return new IllegalStateException(
                    "Cannot sign GCS URL: the configured credentials have no private key. "
                            + "Set storage.gcs.credentials-path to a service-account JSON file, "
                            + "or storage.gcs.signer-service-account to an SA email for IAM-impersonated signing.",
                    cause);
        }
        return cause;
    }

    /**
     * Look up an object's metadata. Returns empty when the object is missing.
     */
    public Optional<Blob> getBlob(String objectName) {
        Storage storage = requireStorage();
        Blob blob = storage.get(BlobId.of(properties.getBucket(), objectName));
        return Optional.ofNullable(blob);
    }

    /**
     * Open a streaming read of an object's content, without buffering it whole in memory.
     * The read is lazy: a missing object or a transport failure surfaces as an exception
     * from the returned stream's {@code read} calls. Callers must close the stream.
     */
    public InputStream openReadStream(String objectName) {
        Storage storage = requireStorage();
        return Channels.newInputStream(storage.reader(BlobId.of(properties.getBucket(), objectName)));
    }

    /**
     * Upload bytes to GCS at the given object name with the given Content-Type and
     * Cache-Control header. Used by the processing pipeline to write resized variants.
     */
    public void uploadObject(String objectName, String contentType, byte[] data, String cacheControl) {
        Storage storage = requireStorage();
        BlobInfo info = BlobInfo.newBuilder(BlobId.of(properties.getBucket(), objectName))
                .setContentType(contentType)
                .setCacheControl(cacheControl)
                .build();
        storage.create(info, data);
    }

    /**
     * Delete an object. Returns true if the object existed and was removed.
     * Logs and swallows any error so cleanup paths don't fail loudly.
     */
    public boolean deleteObject(String objectName) {
        Storage storage = requireStorage();
        try {
            return storage.delete(BlobId.of(properties.getBucket(), objectName));
        } catch (Exception e) {
            log.warn("Failed to delete GCS object {}: {}", objectName, e.getMessage());
            return false;
        }
    }

    private Storage requireStorage() {
        Storage storage = storageProvider.getIfAvailable();
        if (storage == null) {
            throw new IllegalStateException(
                    "GCS is not configured (storage.gcs.enabled=false). Cannot perform media storage operation.");
        }
        return storage;
    }
}
