package com.koval.trainingplannerbackend.config.startup;

import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.beans.factory.support.BeanDefinitionRegistryPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.data.repository.core.support.RepositoryFactoryBeanSupport;
import org.springframework.util.ClassUtils;

/**
 * Makes {@code spring.main.lazy-initialization} (prod) cover the beans it leaves eager.
 *
 * <p>Spring Boot only makes lazy the bean definitions that do not say otherwise, and two kinds do:
 * <ul>
 *   <li>Spring Data registers every repository with an explicit {@code lazyInit=false}, so all of
 *       them (entity metadata, query method parsing) were built on each cold start, about a quarter
 *       of it. They are made lazy: a repository is built when the first bean that needs it is.</li>
 *   <li>Spring Boot's filter that keeps {@code @Scheduled} beans eager inspects every method of
 *       every bean type while the context starts. It is removed; {@link DeferredBeanInitializer}
 *       creates the background-job beans after ready instead.</li>
 * </ul>
 * Nothing changes in an eager context (dev, tests).
 */
@Configuration(proxyBeanMethods = false)
public class LazyInitializationTuning {

    /** Bean name of Spring Boot's {@code ScheduledBeanLazyInitializationExcludeFilter}. */
    static final String BOOT_SCHEDULED_FILTER = "scheduledBeanLazyInitializationExcludeFilter";
    private static final String SPRING_DATA_PACKAGE = "org.springframework.data.";

    /** Runs before Spring Boot's lazy-initialization post-processor, which skips explicit values. */
    @Bean
    static BeanDefinitionRegistryPostProcessor lazyInitializationTuningPostProcessor(Environment environment) {
        return new BeanDefinitionRegistryPostProcessor() {
            @Override
            public void postProcessBeanDefinitionRegistry(BeanDefinitionRegistry registry) {
                if (!environment.getProperty("spring.main.lazy-initialization", Boolean.class, false)) return;
                if (registry.containsBeanDefinition(BOOT_SCHEDULED_FILTER)) {
                    registry.removeBeanDefinition(BOOT_SCHEDULED_FILTER);
                }
                for (String name : registry.getBeanDefinitionNames()) {
                    BeanDefinition definition = registry.getBeanDefinition(name);
                    if (isRepositoryFactory(definition)) definition.setLazyInit(true);
                }
            }

            @Override
            public void postProcessBeanFactory(ConfigurableListableBeanFactory beanFactory) {
                // Nothing to do: the work is done on the registry.
            }
        };
    }

    static boolean isRepositoryFactory(BeanDefinition definition) {
        String className = definition.getBeanClassName();
        if (className == null || !className.startsWith(SPRING_DATA_PACKAGE)) return false;
        ClassLoader classLoader = ClassUtils.getDefaultClassLoader();
        return ClassUtils.isPresent(className, classLoader)
                && RepositoryFactoryBeanSupport.class.isAssignableFrom(ClassUtils.resolveClassName(className, classLoader));
    }
}
