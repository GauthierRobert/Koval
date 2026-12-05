package com.koval.trainingplannerbackend.config;

import com.koval.trainingplannerbackend.BaseIntegrationTest;
import com.koval.trainingplannerbackend.coach.AthleteImportService;
import org.aspectj.lang.annotation.Aspect;
import org.junit.jupiter.api.Test;
import org.springframework.aop.config.AopConfigUtils;
import org.springframework.aop.support.AopUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.core.annotation.AnnotationUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Aspect discovery only looks at beans named {@code *Aspect} (see {@link AopConfig}). */
class AopConfigIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private ConfigurableListableBeanFactory beanFactory;

    @Autowired
    private AthleteImportService athleteImportService;

    @Test
    void autoProxyCreator_onlyConsidersAspectNamedBeans() {
        Object creator = beanFactory.getBean(AopConfigUtils.AUTO_PROXY_CREATOR_BEAN_NAME);
        assertThat((List<?>) ReflectionTestUtils.getField(creator, "includePatterns")).hasSize(1);
    }

    @Test
    void everyAspectBean_matchesTheIncludePattern() {
        for (String name : beanFactory.getBeanNamesForType(Object.class)) {
            Class<?> type = beanFactory.getType(name, false);
            if (type != null && AnnotationUtils.findAnnotation(type, Aspect.class) != null) {
                assertThat(name).as("@Aspect bean %s would be ignored", name).matches(AopConfig.ASPECT_BEAN_NAME_PATTERN);
            }
        }
    }

    @Test
    void auditAspect_stillAdvisesAuditedBeans() {
        assertThat(AopUtils.isAopProxy(athleteImportService)).isTrue();
    }
}
