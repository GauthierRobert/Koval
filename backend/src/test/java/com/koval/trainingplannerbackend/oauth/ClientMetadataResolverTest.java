package com.koval.trainingplannerbackend.oauth;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.net.InetAddress;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ClientMetadataResolverTest {

    private static final String ID = "https://client.example/oauth/metadata.json";

    @Test
    void parse_validDocument_returnsMetadata() {
        var metadata = ClientMetadataResolver.parse(ID, """
                {"client_id": "%s", "client_name": "Example", "redirect_uris": ["https://client.example/cb"]}
                """.formatted(ID));

        assertThat(metadata.clientName()).isEqualTo("Example");
        assertThat(metadata.redirectUris()).containsExactly("https://client.example/cb");
    }

    @Test
    void parse_withoutName_usesHost() {
        var metadata = ClientMetadataResolver.parse(ID, """
                {"client_id": "%s", "redirect_uris": ["https://client.example/cb"]}
                """.formatted(ID));

        assertThat(metadata.clientName()).isEqualTo("client.example");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"client_id\": \"https://other.example/m.json\", \"redirect_uris\": [\"https://client.example/cb\"]}",
            "{\"client_id\": \"" + ID + "\", \"redirect_uris\": []}",
            "{\"client_id\": \"" + ID + "\", \"redirect_uris\": [\"javascript:alert(1)//\"]}",
            "{\"client_id\": \"" + ID + "\", \"redirect_uris\": [\"https://client.example/cb\"], \"client_secret\": \"s\"}",
            "{\"client_id\": \"" + ID + "\", \"redirect_uris\": [\"https://client.example/cb\"], \"token_endpoint_auth_method\": \"client_secret_post\"}",
            "not json",
            "[]"
    })
    void parse_invalidDocument_isRejected(String body) {
        assertThatThrownBy(() -> ClientMetadataResolver.parse(ID, body)).isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "https://client.example",
            "https://client.example/",
            "http://client.example/m.json",
            "https://user:pw@client.example/m.json",
            "https://client.example/m.json#frag",
            "https://client.example/a/../m.json"
    })
    void validUrl_rejectsUrlsTheDraftForbids(String url) {
        assertThatThrownBy(() -> ClientMetadataResolver.validUrl(url)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void isPublic_rejectsInternalAddresses() throws Exception {
        for (String internal : new String[]{"127.0.0.1", "10.1.2.3", "192.168.1.1", "172.16.0.1",
                "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1"}) {
            assertThat(ClientMetadataDocumentFetcher.isPublic(InetAddress.getByName(internal))).as(internal).isFalse();
        }
        assertThat(ClientMetadataDocumentFetcher.isPublic(InetAddress.getByName("8.8.8.8"))).isTrue();
    }
}
