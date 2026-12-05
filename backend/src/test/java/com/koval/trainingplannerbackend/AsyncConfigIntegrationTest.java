package com.koval.trainingplannerbackend;

import com.koval.trainingplannerbackend.config.audit.AuditEntryWriter;
import org.junit.jupiter.api.Test;
import org.springframework.aop.support.AopUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import static org.assertj.core.api.Assertions.assertThat;

/** {@code @Async} is enabled by {@link AsyncConfig} (no {@code @EnableAsync}) and must still apply. */
class AsyncConfigIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private AuditEntryWriter auditEntryWriter;

    @Test
    void asyncMethodOwner_isProxied() {
        assertThat(AopUtils.isAopProxy(auditEntryWriter)).isTrue();
    }

    @Test
    void asyncPostProcessor_onlyConsidersApplicationClasses() {
        AsyncConfig.AppAsyncAnnotationBeanPostProcessor processor = new AsyncConfig.AppAsyncAnnotationBeanPostProcessor();

        assertThat(processor.isEligible(ThreadPoolTaskExecutor.class)).isFalse();
    }
}
