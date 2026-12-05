package com.koval.trainingplannerbackend.config.startup;

import com.koval.trainingplannerbackend.auth.AuthPrincipalService;
import com.koval.trainingplannerbackend.club.feed.ClubFeedSseBroadcaster;
import com.koval.trainingplannerbackend.club.feed.broker.RabbitMqFeedConsumer;
import com.koval.trainingplannerbackend.maintenance.CleanupScheduler;
import org.junit.jupiter.api.Test;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

import static org.assertj.core.api.Assertions.assertThat;

class LazyInitializationConfigTest {

    @Test
    void needsEagerInit_givenScheduledMethods_isTrue() {
        assertThat(LazyInitializationConfig.needsEagerInit(ClubFeedSseBroadcaster.class)).isTrue();
        assertThat(LazyInitializationConfig.needsEagerInit(CleanupScheduler.class)).isTrue();
    }

    @Test
    void needsEagerInit_givenRabbitListener_isTrue() {
        assertThat(LazyInitializationConfig.needsEagerInit(RabbitMqFeedConsumer.class)).isTrue();
    }

    @Test
    void needsEagerInit_givenPlainServiceOrFrameworkBean_isFalse() {
        assertThat(LazyInitializationConfig.needsEagerInit(AuthPrincipalService.class)).isFalse();
        assertThat(LazyInitializationConfig.needsEagerInit(ThreadPoolTaskScheduler.class)).isFalse();
    }
}
