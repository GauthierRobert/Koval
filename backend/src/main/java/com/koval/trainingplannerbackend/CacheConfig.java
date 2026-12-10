package com.koval.trainingplannerbackend;

import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Weigher;
import com.koval.trainingplannerbackend.pacing.gpx.GpxParseResult;
import com.koval.trainingplannerbackend.race.Race;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.AnnotationCacheOperationSource;
import org.springframework.cache.caffeine.CaffeineCache;
import org.springframework.cache.config.CacheManagementConfigUtils;
import org.springframework.cache.interceptor.BeanFactoryCacheOperationSourceAdvisor;
import org.springframework.cache.interceptor.CacheInterceptor;
import org.springframework.cache.interceptor.CacheOperationSource;
import org.springframework.cache.support.SimpleCacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Role;

import java.time.Duration;
import java.util.List;

/**
 * Enables {@code @Cacheable}/{@code @CacheEvict} and binds named caches to bounded Caffeine
 * instances so heap usage is capped and stale entries expire automatically. Without the cache
 * manager, Spring falls back to an unbounded {@code ConcurrentMapCacheManager}.
 *
 * <p>Declares what {@code @EnableCaching} would, except that only this application's classes are
 * looked at for cache annotations. {@code @EnableCaching} inspects every method of every bean the
 * context creates (framework beans included) to decide whether to proxy it: about a quarter of
 * all the memory a cold start allocates, and the garbage collections that come with it.
 */
@Configuration(proxyBeanMethods = false)
public class CacheConfig {

    private static final String APP_PACKAGE = "com.koval.trainingplannerbackend.";

    @Bean
    @Role(BeanDefinition.ROLE_INFRASTRUCTURE)
    public CacheOperationSource cacheOperationSource() {
        return new AppCacheOperationSource();
    }

    @Bean
    @Role(BeanDefinition.ROLE_INFRASTRUCTURE)
    public CacheInterceptor cacheInterceptor(CacheOperationSource cacheOperationSource) {
        CacheInterceptor interceptor = new CacheInterceptor();
        interceptor.setCacheOperationSource(cacheOperationSource);
        return interceptor;
    }

    @Bean(name = CacheManagementConfigUtils.CACHE_ADVISOR_BEAN_NAME)
    @Role(BeanDefinition.ROLE_INFRASTRUCTURE)
    public BeanFactoryCacheOperationSourceAdvisor cacheAdvisor(CacheOperationSource cacheOperationSource,
                                                               CacheInterceptor cacheInterceptor) {
        BeanFactoryCacheOperationSourceAdvisor advisor = new BeanFactoryCacheOperationSourceAdvisor();
        advisor.setCacheOperationSource(cacheOperationSource);
        advisor.setAdvice(cacheInterceptor);
        return advisor;
    }

    @Bean
    public CacheManager cacheManager() {
        SimpleCacheManager manager = new SimpleCacheManager();
        manager.setCaches(List.of(
                // Per-race cached document (GPX blobs excluded) — high read fan-out, evicted on
                // race mutation. Bounded by approximate bytes, not entry count.
                buildWeighed("races", 24L * 1024 * 1024, CacheConfig::raceWeight, Duration.ofHours(1)),
                // Web-search race lookups (Anthropic + web_search tool). Same query repeated
                // during onboarding / search burns tokens; TTL bounds staleness for race dates.
                build("raceSearch", 2_000, Duration.ofHours(24)),
                // Aggregated facets — recomputed by allEntries evict on race mutation; TTL bounds the rebuild storm.
                build("raceSportFacets", 16, Duration.ofMinutes(15)),
                build("raceCountryFacets", 64, Duration.ofMinutes(15)),
                // Every upcoming race with a location, for the catalog map. One entry; evicted on race mutation.
                build("raceMapPins", 4, Duration.ofMinutes(15)),
                // Parsed GPX routes — keyed per (raceId, discipline). Big payloads: bounded by
                // approximate bytes (one RouteCoordinate ≈ 56 bytes).
                buildWeighed("raceRoutes", 16L * 1024 * 1024, CacheConfig::routeWeight, Duration.ofHours(2)),
                // Parsed GPX course (segments + route) per (raceId, discipline), for pacing and the
                // race briefing. A long course is several MB of segments: bounded by approximate bytes
                // so a few ultra courses cannot fill the heap.
                buildWeighed("raceGpxParsed", 16L * 1024 * 1024, CacheConfig::parsedGpxWeight, Duration.ofHours(2)),
                // Power curves derived from FIT samples — heavy compute, per-session immutable post-ingest.
                build("sessionPowerCurves", 10_000, Duration.ofHours(6)),
                // User → club list. Cheap to recompute on miss; short TTL avoids stale roles.
                build("userClubs", 50_000, Duration.ofMinutes(10)),
                // Invite codes for a club. Mutates on redeem; short TTL is a safety net.
                build("clubInviteCodes", 5_000, Duration.ofMinutes(10)),
                // Coach-defined zone systems; evicted on system mutation.
                build("coachZoneSystems", 5_000, Duration.ofMinutes(30)),
                // Active member ids for a club (announcement fan-out, feed enrichment).
                // Evicted on join/leave/approve/reject/role-change.
                build("clubActiveMemberIds", 10_000, Duration.ofMinutes(10)),
                // Club stats per (club, week start), computed over every member's sessions.
                // Not evicted: the short TTL bounds how stale a newly imported activity looks.
                // Callers check club access before reading (the key omits the caller).
                build("clubWeeklyStats", 2_000, Duration.ofMinutes(5)),
                build("clubLeaderboard", 2_000, Duration.ofMinutes(5)),
                build("clubExtendedStats", 2_000, Duration.ofMinutes(5))
                // Zone systems shared through coaching or clubs are deliberately not cached:
                // a stale list kept showing deleted systems and ones the user lost access to.
        ));
        return manager;
    }

    private static CaffeineCache build(String name, long maxSize, Duration ttl) {
        return new CaffeineCache(name, Caffeine.newBuilder()
                .maximumSize(maxSize)
                .expireAfterWrite(ttl)
                .build());
    }

    /**
     * Caffeine cache bounded by total weight instead of entry count (Caffeine does not allow both).
     */
    private static CaffeineCache buildWeighed(String name, long maxWeight, Weigher<Object, Object> weigher,
                                              Duration ttl) {
        return new CaffeineCache(name, Caffeine.newBuilder()
                .maximumWeight(maxWeight)
                .weigher(weigher)
                .expireAfterWrite(ttl)
                .build());
    }

    /** About 1 KB for the race fields, plus any GPX bytes it still carries. */
    static int raceWeight(Object key, Object value) {
        long weight = 1024;
        if (value instanceof Race race) {
            weight += length(race.getSwimGpx()) + length(race.getBikeGpx()) + length(race.getRunGpx());
        }
        return (int) Math.min(Integer.MAX_VALUE, weight);
    }

    /** About 56 bytes per route coordinate (object header + four doubles + list slot). */
    static int routeWeight(Object key, Object value) {
        long weight = value instanceof List<?> list ? 56L * list.size() : 56L;
        return (int) Math.min(Integer.MAX_VALUE, Math.max(1, weight));
    }

    /**
     * About 150 bytes per course segment (record with seven doubles and two GeoPoints) plus
     * {@link #routeWeight} per route coordinate.
     */
    static int parsedGpxWeight(Object key, Object value) {
        long weight = 1024;
        if (value instanceof GpxParseResult parsed) {
            weight += 150L * size(parsed.segments()) + 56L * size(parsed.routeCoordinates());
        }
        return (int) Math.min(Integer.MAX_VALUE, weight);
    }

    private static int size(List<?> list) {
        return list == null ? 0 : list.size();
    }

    private static int length(byte[] bytes) {
        return bytes == null ? 0 : bytes.length;
    }

    /** Annotation-based cache operations, looked up on this application's classes only. */
    static class AppCacheOperationSource extends AnnotationCacheOperationSource {

        AppCacheOperationSource() {
            super(false);
        }

        @Override
        public boolean isCandidateClass(Class<?> targetClass) {
            return targetClass.getName().startsWith(APP_PACKAGE) && super.isCandidateClass(targetClass);
        }
    }
}
