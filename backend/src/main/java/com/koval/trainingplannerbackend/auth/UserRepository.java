package com.koval.trainingplannerbackend.auth;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.data.mongodb.repository.Update;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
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


    Optional<User> findByStravaId(String stravaId);

    Optional<User> findByGoogleId(String googleId);

    Optional<User> findByGarminUserId(String garminUserId);

    Optional<User> findByPolarUserId(String polarUserId);

    Optional<User> findBySuuntoUserId(String suuntoUserId);

    Optional<User> findByCorosOpenId(String corosOpenId);

    Optional<User> findByZwiftUserId(String zwiftUserId);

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
}
