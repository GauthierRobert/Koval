package com.koval.trainingplannerbackend.config;

import org.springframework.aop.aspectj.annotation.AnnotationAwareAspectJAutoProxyCreator;
import org.springframework.aop.config.AopConfigUtils;
import org.springframework.aot.hint.ExecutableMode;
import org.springframework.aot.hint.RuntimeHints;
import org.springframework.aot.hint.RuntimeHintsRegistrar;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.ImportRuntimeHints;
import org.springframework.util.ReflectionUtils;

import java.util.List;

/**
 * Limits {@code @Aspect} discovery to beans named {@code *Aspect} (e.g. {@code auditLogAspect}).
 *
 * <p>The AspectJ auto-proxy creator otherwise resolves the type and reads the annotations of every
 * bean in the context (~900) to find aspects, ~30 ms of each cold start in the native image. With
 * include patterns it skips other bean names without touching their classes. An {@code @Aspect}
 * bean must therefore be named {@code ...Aspect}; {@code AopConfigIntegrationTest} fails if one is
 * not. Advisors declared as {@code Advisor} beans (caching) are unaffected.
 */
@Configuration(proxyBeanMethods = false)
@ImportRuntimeHints(AopConfig.Hints.class)
public class AopConfig {

    static final String ASPECT_BEAN_NAME_PATTERN = ".*Aspect";

    @Bean
    static BeanFactoryPostProcessor aspectBeanNameFilter() {
        return beanFactory -> {
            if (!(beanFactory instanceof BeanDefinitionRegistry registry)
                    || !registry.containsBeanDefinition(AopConfigUtils.AUTO_PROXY_CREATOR_BEAN_NAME)) {
                return;
            }
            BeanDefinition creator = registry.getBeanDefinition(AopConfigUtils.AUTO_PROXY_CREATOR_BEAN_NAME);
            if (AnnotationAwareAspectJAutoProxyCreator.class.getName().equals(creator.getBeanClassName())) {
                creator.getPropertyValues().add("includePatterns", List.of(ASPECT_BEAN_NAME_PATTERN));
            }
        };
    }

    /** The pattern is applied through the bean definition's property values (a setter call). */
    static class Hints implements RuntimeHintsRegistrar {
        @Override
        public void registerHints(RuntimeHints hints, ClassLoader classLoader) {
            hints.reflection().registerMethod(
                    ReflectionUtils.findMethod(AnnotationAwareAspectJAutoProxyCreator.class, "setIncludePatterns", List.class),
                    ExecutableMode.INVOKE);
        }
    }
}
