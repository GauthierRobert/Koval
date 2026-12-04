package com.koval.trainingplannerbackend.integration.nolio.app;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Credentials of the user's own Nolio partner app. A blank secret keeps the stored one, so
 * the form can be saved again without re-pasting secrets; the client secret is required
 * the first time.
 */
public record SaveNolioPersonalAppRequest(
        @NotBlank @Size(max = 200) String clientId,
        @Size(max = 500) String clientSecret,
        @Size(max = 500) String webhookSecret
) {}
