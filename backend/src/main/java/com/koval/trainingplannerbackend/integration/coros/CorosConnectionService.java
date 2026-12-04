package com.koval.trainingplannerbackend.integration.coros;

import com.koval.trainingplannerbackend.auth.AccountLinkingService;
import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/** Connects and disconnects a Koval user's COROS account. Disconnecting revokes the token at COROS. */
@Service
public class CorosConnectionService {

    private static final Logger log = LoggerFactory.getLogger(CorosConnectionService.class);

    private final CorosOAuthService oauthService;
    private final AccountLinkingService accountLinkingService;
    private final UserRepository userRepository;

    public CorosConnectionService(CorosOAuthService oauthService,
                                  AccountLinkingService accountLinkingService,
                                  UserRepository userRepository) {
        this.oauthService = oauthService;
        this.accountLinkingService = accountLinkingService;
        this.userRepository = userRepository;
    }

    /** Exchanges the code (state already verified by the caller) and links the account. */
    public User connect(String userId, String code) {
        CorosOAuthService.CorosTokenResponse tokens = oauthService.exchangeCodeForToken(code);
        return accountLinkingService.linkCoros(userId, tokens.openId(),
                tokens.accessToken(), tokens.refreshToken(), tokens.expiresAt());
    }

    public User disconnect(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (user.getCorosAccessToken() != null) {
            try {
                oauthService.deauthorize(user.getCorosAccessToken());
            } catch (RuntimeException e) {
                log.warn("Could not deauthorize COROS for {}: {}", userId, e.getMessage());
            }
        }
        return accountLinkingService.unlinkCoros(userId);
    }
}
