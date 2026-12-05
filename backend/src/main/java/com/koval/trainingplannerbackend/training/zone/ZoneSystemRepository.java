package com.koval.trainingplannerbackend.training.zone;

import com.koval.trainingplannerbackend.training.model.SportType;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** Spring Data repository for {@link ZoneSystem} documents in the {@code zone_systems} collection. */
@Repository
public interface ZoneSystemRepository extends MongoRepository<ZoneSystem, String> {
    List<ZoneSystem> findByCoachId(String coachId);

    List<ZoneSystem> findByCoachIdAndSportType(String coachId,
                                               SportType sportType);

    Optional<ZoneSystem> findByCoachIdAndName(String coachId, String name);

    /** All defaults for a sport: normally one, but legacy data may hold several. */
    List<ZoneSystem> findByCoachIdAndSportTypeAndDefaultForSportTrue(String coachId, SportType sportType);

    Optional<ZoneSystem> findFirstByCoachIdAndSportTypeAndDefaultForSportTrue(String coachId, SportType sportType);

    List<ZoneSystem> findByCoachIdAndDefaultForSportTrue(String coachId);

    List<ZoneSystem> findByCoachIdIn(List<String> coachIds);
}
