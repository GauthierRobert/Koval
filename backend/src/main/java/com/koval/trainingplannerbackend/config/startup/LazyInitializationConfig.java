package com.koval.trainingplannerbackend.config.startup;

import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.boot.LazyInitializationExcludeFilter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.MethodIntrospector;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.core.annotation.AnnotationUtils;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.annotation.Schedules;
import org.springframework.util.ClassUtils;

import java.lang.annotation.Annotation;
import java.lang.reflect.Method;
import java.util.List;

/**
 * Keeps eager the beans that {@code spring.main.lazy-initialization} would break.
 *
 * <p>The prod profile starts the context lazily: with scale to zero every cold start is on a user's
 * request, and beans that request does not need (integrations, MCP tools, admin, AI) are created on
 * first use instead. Beans with {@code @Scheduled} or {@code @RabbitListener} methods are only
 * registered with the scheduler/listener container when they are created, so they stay eager.
 * Spring Boot already keeps {@code SmartInitializingSingleton} beans eager; listeners and
 * {@code ApplicationReadyEvent} handlers on lazy beans still fire (the bean is created on the event).
 */
@Configuration(proxyBeanMethods = false)
public class LazyInitializationConfig {

    private static final String APP_PACKAGE = "com.koval.trainingplannerbackend.";
    private static final List<Class<? extends Annotation>> EAGER_ONLY =
            List.of(Scheduled.class, Schedules.class, RabbitListener.class);

    @Bean
    static LazyInitializationExcludeFilter eagerScheduledAndListenerBeans() {
        return (beanName, beanDefinition, beanType) -> beanType != null && needsEagerInit(beanType);
    }

    static boolean needsEagerInit(Class<?> beanType) {
        Class<?> type = ClassUtils.getUserClass(beanType);
        if (!type.getName().startsWith(APP_PACKAGE)) return false;
        if (EAGER_ONLY.stream().noneMatch(a -> AnnotationUtils.isCandidateClass(type, a))) return false;
        if (AnnotatedElementUtils.hasAnnotation(type, RabbitListener.class)) return true;
        return !MethodIntrospector.selectMethods(type,
                (MethodIntrospector.MetadataLookup<Boolean>) LazyInitializationConfig::eagerOnlyMethod).isEmpty();
    }

    private static Boolean eagerOnlyMethod(Method method) {
        for (Class<? extends Annotation> annotation : EAGER_ONLY) {
            if (AnnotatedElementUtils.hasAnnotation(method, annotation)) return Boolean.TRUE;
        }
        return null;
    }
}
