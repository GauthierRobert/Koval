package com.koval.trainingplannerbackend.auth;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.data.mongodb.repository.Update;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface UserRepository extends MongoRepository<User, String> {

    /** Only the fields the auth filter needs, read on every principal cache miss. */
    @Query(value = "{ '_id': ?0 }", fields = "{ 'role': 1, 'tokenVersion': 1 }")
    Optional<User> findAuthFieldsById(String id);

    @Query("{ 'lastLogin': { $lt: ?0 }, 'fcmTokens.0': { $exists: true } }")
    List<User> findUsersWithStaleFcmTokens(LocalDateTime lastLoginBefore);

    /** Users currently holding a given FCM device token. */
    List<User> findByFcmTokensContaining(String token);


    /** Lookups by a provider's id for the user (unique sparse index on each {@code connectedAccounts.<PROVIDER>.externalId}). */
    @Query("{ 'connectedAccounts.STRAVA.externalId': ?0 }")
    Optional<User> findByStravaId(String stravaId);

    Optional<User> findByGoogleId(String googleId);

    @Query("{ 'connectedAccounts.GARMIN.externalId': ?0 }")
    Optional<User> findByGarminUserId(String garminUserId);

    @Query("{ 'connectedAccounts.POLAR.externalId': ?0 }")
    Optional<User> findByPolarUserId(String polarUserId);

    @Query("{ 'connectedAccounts.SUUNTO.externalId': ?0 }")
    Optional<User> findBySuuntoUserId(String suuntoUserId);

    @Query("{ 'connectedAccounts.COROS.externalId': ?0 }")
    Optional<User> findByCorosOpenId(String corosOpenId);

    @Query("{ 'connectedAccounts.WAHOO.externalId': ?0 }")
    Optional<User> findByWahooUserId(String wahooUserId);

    @Query("{ 'connectedAccounts.ZWIFT.externalId': ?0 }")
    Optional<User> findByZwiftUserId(String zwiftUserId);

    @Query("{ 'connectedAccounts.NOLIO.externalId': ?0 }")
    Optional<User> findByNolioUserId(String nolioUserId);

    Optional<User> findByEmail(String email);

    Optional<User> findByAlias(String alias);

    boolean existsByAlias(String alias);

    List<User> findByRole(UserRole role);

    List<User> findByIdIn(List<String> ids);

    /** Stores the training-load figures without rewriting the rest of the user document. */
    @Query("{ '_id': ?0 }")
    @Update("{ '$set': { 'ctl': ?1, 'atl': ?2, 'tsb': ?3 } }")
    void updateLoadMetrics(String userId, double ctl, double atl, double tsb);

    /** Users by id projected to their alias only ({@code _id} + {@code alias}); never save the result. */
    @Query(value = "{ '_id': { $in: ?0 } }", fields = "{ 'alias': 1 }")
    List<User> findAliasesByIdIn(Collection<String> ids);

    /** A user projected to {@code displayName}, for name lookups. Never save the result. */
    @Query(fields = "{ 'displayName': 1 }")
    Optional<User> findDisplayNameById(String id);

    /** Users projected to {@code displayName}, for batch name lookups. Never save the results. */
    @Query(fields = "{ 'displayName': 1 }")
    List<User> findDisplayNamesByIdIn(Collection<String> ids);

    // Projected, read-only lookups: the returned users hold only the listed fields (plus _id).
    // Never save them, the missing fields would be erased.

    /** Public identity of users (club/chat member lists, mentions): displayName, alias, profilePicture. */
    @Query(value = "{ '_id': { $in: ?0 } }", fields = "{ 'displayName': 1, 'alias': 1, 'profilePicture': 1 }")
    List<User> findDisplayInfoByIdIn(Collection<String> ids);

    /** Time zone of users (daily reminder job). */
    @Query(value = "{ '_id': { $in: ?0 } }", fields = "{ 'timeZone': 1 }")
    List<User> findTimeZonesByIdIn(Collection<String> ids);

    /** Push targets of users: FCM tokens and notification preferences. */
    @Query(value = "{ '_id': { $in: ?0 } }", fields = "{ 'fcmTokens': 1, 'notificationPreferences': 1 }")
    List<User> findNotificationTargetsByIdIn(Collection<String> ids);

    /** Same filter as {@link #findUsersWithStaleFcmTokens}, only the token lists loaded. */
    @Query(value = "{ 'lastLogin': { $lt: ?0 }, 'fcmTokens.0': { $exists: true } }", fields = "{ 'fcmTokens': 1 }")
    List<User> findFcmTokensOfStaleUsers(LocalDateTime lastLoginBefore);

    /** Empties the FCM token list of every user matched by {@link #findUsersWithStaleFcmTokens}; returns the modified count. */
    @Query("{ 'lastLogin': { $lt: ?0 }, 'fcmTokens.0': { $exists: true } }")
    @Update("{ '$set': { 'fcmTokens': [] } }")
    long clearFcmTokensOfStaleUsers(LocalDateTime lastLoginBefore);

    /**
     * {@link #findByIdIn}, projected to what a coach's athlete list shows
     * ({@code coach.dto.AthleteResponse}). Never save these.
     */
    @Query(fields = "{ 'displayName': 1, 'alias': 1, 'profilePicture': 1, 'role': 1, 'ftp': 1, 'weightKg': 1,"
            + " 'functionalThresholdPace': 1, 'criticalSwimSpeed': 1, 'pace5k': 1, 'pace10k': 1,"
            + " 'paceHalfMarathon': 1, 'paceMarathon': 1, 'vo2maxPower': 1, 'vo2maxPace': 1,"
            + " 'customZoneReferenceValues': 1 }")
    List<User> findAthleteSummariesByIdIn(List<String> ids);

    /** Users with one of these emails (exact match, like {@link #findByEmail}), id and email only. */
    @Query(fields = "{ 'email': 1 }")
    List<User> findIdsByEmailIn(Collection<String> emails);
}
