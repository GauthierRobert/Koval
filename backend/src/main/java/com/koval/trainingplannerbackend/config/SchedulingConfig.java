package com.koval.trainingplannerbackend.config;

import org.springframework.aop.framework.AopProxyUtils;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Role;
import org.springframework.scheduling.annotation.ScheduledAnnotationBeanPostProcessor;
import org.springframework.scheduling.config.TaskManagementConfigUtils;

/**
 * Enables {@code @Scheduled} as {@code @EnableScheduling} would, except that only this
 * application's classes are checked for {@code @Scheduled}.
 *
 * <p>{@code @EnableScheduling} inspects every method of every bean the context creates, framework
 * beans included, which allocates ~8 MB and costs each cold start in the native image. No
 * framework bean has {@code @Scheduled} methods ({@code SchedulingConfigIntegrationTest} fails if
 * one does). The bean name is the one {@code @EnableScheduling} uses, so Spring Boot's task
 * scheduler auto-configuration still applies.
 */
@Configuration(proxyBeanMethods = false)
public class SchedulingConfig {

    static final String APP_PACKAGE = "com.koval.trainingplannerbackend.";

    @Bean(name = TaskManagementConfigUtils.SCHEDULED_ANNOTATION_PROCESSOR_BEAN_NAME)
    @Role(BeanDefinition.ROLE_INFRASTRUCTURE)
    static ScheduledAnnotationBeanPostProcessor scheduledAnnotationProcessor() {
        return new AppScheduledAnnotationBeanPostProcessor();
    }

    static class AppScheduledAnnotationBeanPostProcessor extends ScheduledAnnotationBeanPostProcessor {
        @Override
        public Object postProcessAfterInitialization(Object bean, String beanName) {
            if (!AopProxyUtils.ultimateTargetClass(bean).getName().startsWith(APP_PACKAGE)) return bean;
            return super.postProcessAfterInitialization(bean, beanName);
        }
    }
}
