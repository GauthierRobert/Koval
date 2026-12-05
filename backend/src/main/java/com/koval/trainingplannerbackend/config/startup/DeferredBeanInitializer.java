package com.koval.trainingplannerbackend.config.startup;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.MethodIntrospector;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.core.annotation.AnnotationUtils;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.annotation.Schedules;
import org.springframework.stereotype.Component;
import org.springframework.util.ClassUtils;

import java.lang.annotation.Annotation;
import java.lang.reflect.Method;
import java.time.Duration;
import java.util.List;

/**
 * Creates the background-job beans after startup instead of during it.
 *
 * <p>The prod profile starts the context lazily ({@code spring.main.lazy-initialization}): with
 * scale to zero every cold start is on a user's request, and beans that request does not need are
 * created on first use. Beans with {@code @Scheduled} or {@code @RabbitListener} methods are only
 * registered with the scheduler/listener container once they exist, and nothing asks for them, so
 * they (and what they inject: notifications, Firebase, media storage, ...) are created here, in a
 * virtual thread {@code app.startup-tasks.delay} after the application is ready. Jobs registered
 * that late are scheduled at once. In an eager context (dev, tests) they already exist and this
 * does nothing. With {@code app.startup-tasks.async=false} it runs inline.
 *
 * <p>Spring Boot would keep {@code @Scheduled} beans eager under lazy initialization;
 * {@link LazyInitializationTuning} removes the filter that does it.
 */
@Component
public class DeferredBeanInitializer {

    private static final Logger log = LoggerFactory.getLogger(DeferredBeanInitializer.class);
    private static final List<Class<? extends Annotation>> REGISTERED_ON_CREATION =
            List.of(Scheduled.class, Schedules.class, RabbitListener.class);

    private final ConfigurableListableBeanFactory beanFactory;
    private final Duration delay;
    private final boolean async;
    private volatile boolean closing;

    public DeferredBeanInitializer(ConfigurableListableBeanFactory beanFactory,
                                   @Value("${app.startup-tasks.delay:PT3S}") Duration delay,
                                   @Value("${app.startup-tasks.async:true}") boolean async) {
        this.beanFactory = beanFactory;
        this.delay = delay;
        this.async = async;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        if (!async) {
            initializeDeferredBeans();
            return;
        }
        Thread.ofVirtual().name("deferred-beans").start(() -> {
            try {
                Thread.sleep(delay);
                initializeDeferredBeans();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
    }

    /** An instance stopped within the delay (scale-in) must not start creating beans. */
    @EventListener(ContextClosedEvent.class)
    public void onContextClosed() {
        closing = true;
    }

    /** Creates every background-job bean that does not exist yet; returns how many it created. */
    int initializeDeferredBeans() {
        int created = 0;
        for (String name : beanFactory.getBeanDefinitionNames()) {
            if (closing) break;
            if (beanFactory.containsSingleton(name) || !isBackgroundJobBean(name)) continue;
            try {
                beanFactory.getBean(name);
                created++;
            } catch (RuntimeException e) {
                log.error("Could not create background-job bean '{}'", name, e);
            }
        }
        if (created > 0) log.info("Created {} background-job beans after startup", created);
        return created;
    }

    private boolean isBackgroundJobBean(String name) {
        if (beanFactory.getBeanDefinition(name).isAbstract() || !beanFactory.isSingleton(name)) return false;
        Class<?> type = beanFactory.getType(name, false);
        return type != null && registersOnCreation(type);
    }

    /** Whether the type has {@code @Scheduled}/{@code @RabbitListener} methods (or is a listener). */
    static boolean registersOnCreation(Class<?> beanType) {
        Class<?> type = ClassUtils.getUserClass(beanType);
        if (REGISTERED_ON_CREATION.stream().noneMatch(a -> AnnotationUtils.isCandidateClass(type, a))) {
            return false;
        }
        if (AnnotatedElementUtils.hasAnnotation(type, RabbitListener.class)) return true;
        return !MethodIntrospector.selectMethods(type,
                (MethodIntrospector.MetadataLookup<Boolean>) DeferredBeanInitializer::registeredOnCreation)
                .isEmpty();
    }

    private static Boolean registeredOnCreation(Method method) {
        for (Class<? extends Annotation> annotation : REGISTERED_ON_CREATION) {
            if (AnnotatedElementUtils.hasAnnotation(method, annotation)) return Boolean.TRUE;
        }
        return null;
    }
}
