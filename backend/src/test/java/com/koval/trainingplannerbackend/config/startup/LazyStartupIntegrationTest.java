package com.koval.trainingplannerbackend.config.startup;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.club.feed.ClubFeedSseBroadcaster;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Prod starts the context with {@code spring.main.lazy-initialization=true}: the app must still
 * serve requests, and its scheduled beans are created after ready (inline in tests).
 */
@TestPropertySource(properties = "spring.main.lazy-initialization=true")
class LazyStartupIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private ConfigurableListableBeanFactory beanFactory;

    @Test
    void lazyContext_createsScheduledBeansAfterReadyAndServesRequests() throws Exception {
        String scheduledBean = beanFactory.getBeanNamesForType(ClubFeedSseBroadcaster.class)[0];
        assertThat(beanFactory.getBeanDefinition(scheduledBean).isLazyInit()).isTrue();
        assertThat(beanFactory.containsBeanDefinition(LazyInitializationTuning.BOOT_SCHEDULED_FILTER)).isFalse();
        assertThat(beanFactory.containsSingleton(scheduledBean)).isTrue();
        // Spring Data registers repositories as explicitly eager; the lazy context makes them lazy.
        assertThat(beanFactory.getBeanDefinition("raceRepository").isLazyInit()).isTrue();

        String token = loginUser("lazy-user", "Lazy", "ATHLETE");
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }
}
