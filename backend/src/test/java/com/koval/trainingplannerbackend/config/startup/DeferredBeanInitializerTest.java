package com.koval.trainingplannerbackend.config.startup;

import com.koval.trainingplannerbackend.auth.AuthPrincipalService;
import com.koval.trainingplannerbackend.club.feed.ClubFeedSseBroadcaster;
import com.koval.trainingplannerbackend.club.feed.broker.RabbitMqFeedConsumer;
import com.koval.trainingplannerbackend.maintenance.CleanupScheduler;
import org.junit.jupiter.api.Test;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

import static org.assertj.core.api.Assertions.assertThat;

class DeferredBeanInitializerTest {

    @Test
    void registersOnCreation_givenScheduledMethods_isTrue() {
        assertThat(DeferredBeanInitializer.registersOnCreation(ClubFeedSseBroadcaster.class)).isTrue();
        assertThat(DeferredBeanInitializer.registersOnCreation(CleanupScheduler.class)).isTrue();
    }

    @Test
    void registersOnCreation_givenRabbitListener_isTrue() {
        assertThat(DeferredBeanInitializer.registersOnCreation(RabbitMqFeedConsumer.class)).isTrue();
    }

    @Test
    void registersOnCreation_givenPlainServiceOrFrameworkBean_isFalse() {
        assertThat(DeferredBeanInitializer.registersOnCreation(AuthPrincipalService.class)).isFalse();
        assertThat(DeferredBeanInitializer.registersOnCreation(ThreadPoolTaskScheduler.class)).isFalse();
    }
}
