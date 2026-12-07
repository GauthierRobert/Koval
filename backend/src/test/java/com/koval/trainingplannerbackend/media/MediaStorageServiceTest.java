package com.koval.trainingplannerbackend.media;

import com.google.cloud.storage.Blob;
import com.google.cloud.storage.BlobId;
import com.google.cloud.storage.BlobInfo;
import com.google.cloud.storage.Storage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;

import java.net.URI;
import java.net.URL;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MediaStorageServiceTest {

    private static final String BUCKET = "koval-media";

    @Mock private ObjectProvider<Storage> storageProvider;
    @Mock private Storage storage;

    private MediaStorageProperties properties;
    private MediaStorageService service;

    @BeforeEach
    void setUp() {
        properties = new MediaStorageProperties();
        properties.setEnabled(true);
        properties.setBucket(BUCKET);
        lenient().when(storageProvider.getIfAvailable()).thenReturn(storage);
        service = new MediaStorageService(storageProvider, properties);
    }

    private static URL url(String path) throws Exception {
        return URI.create("https://storage.example/" + path).toURL();
    }

    // --- isEnabled / requireStorage ---

    @Test
    void isEnabled_givenPropertyDisabled_returnsFalse() {
        properties.setEnabled(false);

        assertThat(service.isEnabled()).isFalse();
    }

    @Test
    void isEnabled_givenEnabledButNoStorageBean_returnsFalse() {
        when(storageProvider.getIfAvailable()).thenReturn(null);

        assertThat(service.isEnabled()).isFalse();
    }

    @Test
    void isEnabled_givenEnabledWithStorage_returnsTrue() {
        assertThat(service.isEnabled()).isTrue();
        assertThat(service.getProperties()).isSameAs(properties);
    }

    @Test
    void getBlob_givenNoStorageBean_throwsIllegalState() {
        when(storageProvider.getIfAvailable()).thenReturn(null);

        assertThatThrownBy(() -> service.getBlob("a.png"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("GCS is not configured");
    }

    // --- getBlob ---

    @Test
    void getBlob_givenMissingObject_returnsEmpty() {
        when(storage.get(BlobId.of(BUCKET, "a.png"))).thenReturn(null);

        assertThat(service.getBlob("a.png")).isEmpty();
    }

    @Test
    void getBlob_givenExistingObject_returnsBlob() {
        Blob blob = mock(Blob.class);
        when(storage.get(BlobId.of(BUCKET, "a.png"))).thenReturn(blob);

        assertThat(service.getBlob("a.png")).containsSame(blob);
    }

    // --- uploadObject ---

    @Test
    void uploadObject_givenBytes_createsBlobWithTypeAndCacheControlInBucket() {
        byte[] data = {1, 2};

        service.uploadObject("v/thumb.jpg", "image/jpeg", data, "public, max-age=60");

        ArgumentCaptor<BlobInfo> info = ArgumentCaptor.forClass(BlobInfo.class);
        verify(storage).create(info.capture(), eq(data));
        assertThat(info.getValue().getBucket()).isEqualTo(BUCKET);
        assertThat(info.getValue().getName()).isEqualTo("v/thumb.jpg");
        assertThat(info.getValue().getContentType()).isEqualTo("image/jpeg");
        assertThat(info.getValue().getCacheControl()).isEqualTo("public, max-age=60");
    }

    // --- deleteObject ---

    @Test
    void deleteObject_givenExistingObject_returnsTrue() {
        when(storage.delete(BlobId.of(BUCKET, "a.png"))).thenReturn(true);

        assertThat(service.deleteObject("a.png")).isTrue();
    }

    @Test
    void deleteObjects_deletesInOneBatchAndRetriesOnlyTheObjectsNotDeleted() {
        BlobId a = BlobId.of(BUCKET, "a.png");
        BlobId b = BlobId.of(BUCKET, "b.png");
        BlobId c = BlobId.of(BUCKET, "c.png");
        when(storage.delete(List.of(a, b, c))).thenReturn(List.of(true, false, true));
        when(storage.delete(b)).thenReturn(false);

        service.deleteObjects(List.of("a.png", "b.png", "c.png"));

        verify(storage).delete(b);
        verify(storage, never()).delete(a);
        verify(storage, never()).delete(c);
    }

    @Test
    void deleteObjects_givenBatchUnsupported_deletesOneByOne() {
        when(storage.delete(org.mockito.ArgumentMatchers.<Iterable<BlobId>>any()))
                .thenThrow(new RuntimeException("batch not supported"));
        when(storage.delete(BlobId.of(BUCKET, "a.png"))).thenReturn(true);
        when(storage.delete(BlobId.of(BUCKET, "b.png"))).thenThrow(new RuntimeException("boom"));

        service.deleteObjects(List.of("a.png", "b.png"));

        verify(storage).delete(BlobId.of(BUCKET, "a.png"));
        verify(storage).delete(BlobId.of(BUCKET, "b.png"));
    }

    @Test
    void deleteObjects_splitsIntoBatchesOfAHundred() {
        List<String> names = java.util.stream.IntStream.range(0, 150).mapToObj(i -> "o" + i).toList();
        when(storage.delete(org.mockito.ArgumentMatchers.<Iterable<BlobId>>any())).thenAnswer(inv -> {
            List<Boolean> ok = new java.util.ArrayList<>();
            inv.<Iterable<BlobId>>getArgument(0).forEach(id -> ok.add(true));
            return ok;
        });

        service.deleteObjects(names);

        verify(storage, org.mockito.Mockito.times(2)).delete(org.mockito.ArgumentMatchers.<Iterable<BlobId>>any());
        verify(storage, never()).delete(any(BlobId.class));
    }

    @Test
    void deleteObjects_givenStorageNotConfigured_throws() {
        when(storageProvider.getIfAvailable()).thenReturn(null);

        assertThatThrownBy(() -> service.deleteObjects(List.of("a.png")))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void deleteObject_givenStorageError_swallowsAndReturnsFalse() {
        when(storage.delete(BlobId.of(BUCKET, "a.png"))).thenThrow(new RuntimeException("boom"));

        assertThat(service.deleteObject("a.png")).isFalse();
    }

    // --- signed URLs ---

    @Test
    void signedUploadUrl_givenObject_signsPutWithUploadTtlAndContentType() throws Exception {
        URL signed = url("upload");
        when(storage.signUrl(any(BlobInfo.class), anyLong(), any(TimeUnit.class),
                any(Storage.SignUrlOption[].class))).thenReturn(signed);

        URL result = service.signedUploadUrl("u/a.png", "image/png", 1024);

        assertThat(result).isSameAs(signed);
        ArgumentCaptor<BlobInfo> info = ArgumentCaptor.forClass(BlobInfo.class);
        verify(storage).signUrl(info.capture(), eq(15L), eq(TimeUnit.MINUTES),
                any(Storage.SignUrlOption[].class));
        assertThat(info.getValue().getBucket()).isEqualTo(BUCKET);
        assertThat(info.getValue().getName()).isEqualTo("u/a.png");
        assertThat(info.getValue().getContentType()).isEqualTo("image/png");
    }

    @Test
    void signedUploadUrl_givenCredentialsWithoutSigningKey_throwsExplanatoryError() {
        IllegalStateException cause = new IllegalStateException("Signing key was not provided");
        when(storage.signUrl(any(BlobInfo.class), anyLong(), any(TimeUnit.class),
                any(Storage.SignUrlOption[].class))).thenThrow(cause);

        assertThatThrownBy(() -> service.signedUploadUrl("u/a.png", "image/png", 1))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("no private key")
                .hasCause(cause);
    }

    @Test
    void signedReadUrl_givenOtherIllegalState_rethrowsOriginal() {
        IllegalStateException cause = new IllegalStateException("something else");
        when(storage.signUrl(any(BlobInfo.class), anyLong(), any(TimeUnit.class),
                any(Storage.SignUrlOption[].class))).thenThrow(cause);

        assertThatThrownBy(() -> service.signedReadUrl("u/a.png")).isSameAs(cause);
    }

    @Test
    void signedReadUrl_givenNullMessage_rethrowsOriginal() {
        IllegalStateException cause = new IllegalStateException();
        when(storage.signUrl(any(BlobInfo.class), anyLong(), any(TimeUnit.class),
                any(Storage.SignUrlOption[].class))).thenThrow(cause);

        assertThatThrownBy(() -> service.signedReadUrl("u/a.png")).isSameAs(cause);
    }

    @Test
    void signedReadUrl_givenRepeatedCalls_signsOncePerObjectWithReadTtl() throws Exception {
        URL a = url("a");
        URL b = url("b");
        when(storage.signUrl(any(BlobInfo.class), anyLong(), any(TimeUnit.class),
                any(Storage.SignUrlOption[].class))).thenReturn(a, b);

        assertThat(service.signedReadUrl("x.png")).isSameAs(a);
        assertThat(service.signedReadUrl("x.png")).isSameAs(a);
        assertThat(service.signedReadUrl("y.png")).isSameAs(b);

        ArgumentCaptor<BlobInfo> info = ArgumentCaptor.forClass(BlobInfo.class);
        verify(storage, times(2)).signUrl(info.capture(), eq(24 * 60L), eq(TimeUnit.MINUTES),
                any(Storage.SignUrlOption[].class));
        assertThat(info.getAllValues()).extracting(BlobInfo::getName).containsExactly("x.png", "y.png");
    }

    @Test
    void signedReadUrlMinValidity_isHalfTheReadTtl() {
        assertThat(service.signedReadUrlMinValidity()).isEqualTo(Duration.ofHours(12));
    }

    // --- properties defaults ---

    @Test
    void mediaStorageProperties_givenDefaults_matchDocumentedValues() {
        MediaStorageProperties defaults = new MediaStorageProperties();

        assertThat(defaults.isEnabled()).isFalse();
        assertThat(defaults.getSignedUrlUploadTtl()).isEqualTo(Duration.ofMinutes(15));
        assertThat(defaults.getSignedUrlReadTtl()).isEqualTo(Duration.ofHours(24));
        assertThat(defaults.getMaxUploadSizeBytes()).isEqualTo(8L * 1024 * 1024);
        assertThat(defaults.getUnconfirmedRetention()).isEqualTo(Duration.ofHours(24));
        assertThat(defaults.getAllowedContentTypes())
                .isEqualTo(List.of("image/jpeg", "image/png", "image/webp", "image/heic"));
    }
}
