package com.koval.trainingplannerbackend.oauth;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class RedirectUriPolicyTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "https://claude.ai/api/mcp/auth_callback",
            "https://example.com/cb?x=1",
            "http://localhost:6274/oauth/callback",
            "http://127.0.0.1:33418/callback",
            "http://[::1]:8000/cb",
            "cursor://anysphere.cursor-retrieval/oauth/user-koval/callback",
            "com.example.app://oauth/callback"
    })
    void allowed(String uri) {
        assertThat(RedirectUriPolicy.isAllowed(uri)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "javascript:alert(document.domain)//",
            "JavaScript:fetch('//evil')",
            "javascript://%0aalert(1)",
            "data:text/html,<script>alert(1)</script>",
            "vbscript:msgbox",
            "file:///etc/passwd",
            "http://evil.example/cb",
            "https://claude.ai/cb#frag",
            "/relative/path",
            "https:///no-host",
            " https://claude.ai/cb",
            "mailto:someone@example.com",
            ""
    })
    void rejected(String uri) {
        assertThat(RedirectUriPolicy.isAllowed(uri)).isFalse();
    }
}
