package com.koval.trainingplannerbackend.config.startup;

import com.koval.trainingplannerbackend.auth.AuthPrincipalService;
import com.koval.trainingplannerbackend.club.feed.ClubFeedSseBroadcaster;
import com.koval.trainingplannerbackend.club.feed.broker.RabbitMqFeedConsumer;
import com.koval.trainingplannerbackend.maintenance.CleanupScheduler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.beans.factory.support.RootBeanDefinition;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

import java.time.Duration;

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

    @Test
    void initializeDeferredBeans_createsJobBeansUntilTheContextCloses() {
        DefaultListableBeanFactory beanFactory = new DefaultListableBeanFactory();
        beanFactory.registerBeanDefinition("job", new RootBeanDefinition(Job.class));
        DeferredBeanInitializer initializer = new DeferredBeanInitializer(beanFactory, Duration.ZERO, false);

        initializer.onContextClosed();
        assertThat(initializer.initializeDeferredBeans()).isZero();
        assertThat(beanFactory.containsSingleton("job")).isFalse();

        DeferredBeanInitializer open = new DeferredBeanInitializer(beanFactory, Duration.ZERO, false);
        assertThat(open.initializeDeferredBeans()).isEqualTo(1);
        assertThat(beanFactory.containsSingleton("job")).isTrue();
    }

    static class Job {
        @Scheduled(fixedDelay = 1000)
        void run() {
        }
    }
}
