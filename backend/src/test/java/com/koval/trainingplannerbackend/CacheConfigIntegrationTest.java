package com.koval.trainingplannerbackend;

import com.koval.trainingplannerbackend.coach.AthleteImportService;
import com.koval.trainingplannerbackend.config.ScheduledJobLock;
import com.koval.trainingplannerbackend.race.Race;
import com.koval.trainingplannerbackend.race.RaceRepository;
import com.koval.trainingplannerbackend.race.RaceService;
import org.junit.jupiter.api.Test;
import org.springframework.aop.support.AopUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Caching is declared by {@link CacheConfig} (no {@code @EnableCaching}) and the audit aspect is
 * limited to application classes: both must still apply to the app's beans.
 */
class CacheConfigIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private RaceService raceService;

    @Autowired
    private RaceRepository raceRepository;

    @Autowired
    private CacheManager cacheManager;

    @Autowired
    private ScheduledJobLock scheduledJobLock;

    @Autowired
    private AthleteImportService athleteImportService;

    @Test
    void cacheableMethod_isProxiedAndCachesItsResult() {
        Race race = new Race();
        race.setTitle("Cache Classic");
        String id = raceRepository.save(race).getId();
        cacheManager.getCache("races").clear();

        assertThat(AopUtils.isAopProxy(raceService)).isTrue();
        raceService.getRaceById(id);

        assertThat(cacheManager.getCache("races").get(id)).isNotNull();
    }

    @Test
    void beanWithoutCacheAnnotations_isNotProxied() {
        assertThat(AopUtils.isAopProxy(scheduledJobLock)).isFalse();
    }

    @Test
    void auditedMethod_isStillAdvised() {
        assertThat(AopUtils.isAopProxy(athleteImportService)).isTrue();
    }

    @Test
    void cacheOperationSource_onlyConsidersApplicationClasses() {
        CacheConfig.AppCacheOperationSource source = new CacheConfig.AppCacheOperationSource();

        assertThat(source.isCandidateClass(RaceService.class)).isTrue();
        assertThat(source.isCandidateClass(ThreadPoolTaskScheduler.class)).isFalse();
    }
}
