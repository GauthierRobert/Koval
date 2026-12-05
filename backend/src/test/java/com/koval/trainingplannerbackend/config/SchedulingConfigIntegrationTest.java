package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.AopProxyUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.core.MethodIntrospector;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.config.ScheduledTaskHolder;
import org.springframework.scheduling.config.TaskManagementConfigUtils;

import java.lang.reflect.Method;
import java.util.HashSet;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/** {@code @Scheduled} is only looked for on this application's beans (see {@link SchedulingConfig}). */
class SchedulingConfigIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private ConfigurableListableBeanFactory beanFactory;

    @Test
    void scheduledProcessor_isTheAppOnlyOne() {
        assertThat(processor()).isInstanceOf(SchedulingConfig.AppScheduledAnnotationBeanPostProcessor.class);
    }

    @Test
    void everyScheduledMethodOfTheContext_isScheduled_andBelongsToTheApp() {
        Set<Method> declared = new HashSet<>();
        for (String name : beanFactory.getSingletonNames()) {
            Object bean = beanFactory.getSingleton(name);
            if (bean == null) continue;
            Class<?> type = AopProxyUtils.ultimateTargetClass(bean);
            Set<Method> methods = MethodIntrospector.selectMethods(type,
                    (MethodIntrospector.MetadataLookup<Boolean>) m ->
                            AnnotatedElementUtils.hasAnnotation(m, Scheduled.class) ? Boolean.TRUE : null).keySet();
            if (!methods.isEmpty()) {
                assertThat(type.getName()).as("@Scheduled methods of bean '%s' would never run", name)
                        .startsWith(SchedulingConfig.APP_PACKAGE);
            }
            declared.addAll(methods);
        }

        // The task's runnable wraps a ScheduledMethodRunnable, which describes itself as "Class.method".
        Set<String> scheduled = processor().getScheduledTasks().stream()
                .map(task -> task.getTask().getRunnable().toString())
                .collect(Collectors.toSet());
        assertThat(declared).isNotEmpty();
        assertThat(scheduled).containsAll(declared.stream()
                .map(m -> m.getDeclaringClass().getName() + "." + m.getName())
                .toList());
    }

    private ScheduledTaskHolder processor() {
        return (ScheduledTaskHolder) beanFactory.getBean(TaskManagementConfigUtils.SCHEDULED_ANNOTATION_PROCESSOR_BEAN_NAME);
    }
}
