package com.koval.trainingplannerbackend.oauth;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.Set;

/**
 * Which redirect URIs an OAuth client may register and be redirected to.
 *
 * <p>Allowed (RFC 8252 / OAuth 2.1): {@code https} URLs with a host; {@code http} only on loopback
 * hosts; private-use schemes of native apps (e.g. {@code cursor://…}). Rejected: anything the
 * browser would execute or read locally ({@code javascript:}, {@code data:}, {@code vbscript:},
 * {@code file:}, {@code blob:}, {@code about:}), plain {@code http} to a remote host, relative
 * URIs and URIs with a fragment. The consent page follows the redirect with
 * {@code window.location}, so a {@code javascript:} URI here would be script execution on the
 * Koval origin.
 */
final class RedirectUriPolicy {

    static final int MAX_LENGTH = 2048;
    private static final Set<String> FORBIDDEN_SCHEMES =
            Set.of("javascript", "data", "vbscript", "file", "blob", "about", "filesystem", "ws", "wss");
    private static final Set<String> LOOPBACK_HOSTS = Set.of("localhost", "127.0.0.1", "[::1]", "::1");

    private RedirectUriPolicy() {}

    static boolean isAllowed(String raw) {
        if (raw == null || raw.isBlank() || raw.length() > MAX_LENGTH) return false;
        if (!raw.equals(raw.strip()) || raw.chars().anyMatch(c -> c < 0x20 || c == 0x7f)) return false;
        URI uri;
        try {
            uri = new URI(raw);
        } catch (URISyntaxException e) {
            return false;
        }
        String scheme = uri.getScheme();
        if (scheme == null || uri.getRawFragment() != null) return false;
        scheme = scheme.toLowerCase(Locale.ROOT);
        if (FORBIDDEN_SCHEMES.contains(scheme)) return false;
        String host = uri.getHost();
        return switch (scheme) {
            case "https" -> host != null && !host.isBlank();
            case "http" -> host != null && LOOPBACK_HOSTS.contains(host.toLowerCase(Locale.ROOT));
            // Private-use scheme of a native app: must be hierarchical (scheme://...) not opaque.
            default -> !uri.isOpaque() && scheme.matches("[a-z][a-z0-9+.-]{1,63}");
        };
    }
}
