package com.koval.trainingplannerbackend.oauth;

import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * Downloads an OAuth Client ID Metadata Document (the JSON a client publishes at its
 * {@code client_id} URL). The URL comes from anyone who opens {@code /oauth/authorize}, so the
 * request is fenced against server-side request forgery: https only, the host must resolve to
 * public addresses only (no loopback, private, link-local such as the cloud metadata server, or
 * multicast range), redirects are not followed, and the body is cut at {@link #MAX_BYTES}.
 */
@Component
class ClientMetadataDocumentFetcher {

    /** Size cap suggested by the draft for metadata documents. */
    static final int MAX_BYTES = 5 * 1024;
    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    /** Returns the document body; throws {@link IllegalArgumentException} with a safe message. */
    String fetch(URI url) {
        requirePublicHost(url.getHost());
        HttpRequest request = HttpRequest.newBuilder(url)
                .timeout(TIMEOUT)
                .header("Accept", "application/json")
                .GET()
                .build();
        try {
            HttpResponse<InputStream> response = httpClient.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream body = response.body()) {
                if (response.statusCode() != 200) {
                    throw new IllegalArgumentException("client metadata document returned HTTP " + response.statusCode());
                }
                byte[] bytes = body.readNBytes(MAX_BYTES + 1);
                if (bytes.length > MAX_BYTES) {
                    throw new IllegalArgumentException("client metadata document is larger than " + MAX_BYTES + " bytes");
                }
                return new String(bytes, StandardCharsets.UTF_8);
            }
        } catch (IOException e) {
            throw new IllegalArgumentException("client metadata document could not be fetched");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalArgumentException("client metadata document could not be fetched");
        }
    }

    private static void requirePublicHost(String host) {
        InetAddress[] addresses;
        try {
            addresses = InetAddress.getAllByName(host);
        } catch (UnknownHostException e) {
            throw new IllegalArgumentException("client_id host does not resolve");
        }
        for (InetAddress address : addresses) {
            if (!isPublic(address)) {
                throw new IllegalArgumentException("client_id host must be a public address");
            }
        }
    }

    static boolean isPublic(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) {
            return false;
        }
        byte[] b = address.getAddress();
        if (b.length == 4) {
            int first = b[0] & 0xff;
            int second = b[1] & 0xff;
            // 100.64.0.0/10 (carrier-grade NAT) and 0.0.0.0/8 are not reachable public hosts.
            return first != 0 && !(first == 100 && second >= 64 && second <= 127);
        }
        // IPv6 unique local addresses fc00::/7.
        return (b[0] & 0xfe) != 0xfc;
    }
}
