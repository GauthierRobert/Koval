package com.koval.trainingplannerbackend.club;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.List;

/**
 * Public identity of the users shown in club views (member lists, feeds, stats, mentions).
 *
 * <p>Returns read-only, projected {@link User}s holding only {@code id}, {@code displayName},
 * {@code alias} and {@code profilePicture}: never save them (the other fields would be erased),
 * and load the full user through {@code UserService} when anything else is needed.
 */
@Component
public class ClubUserDirectory {

    private final UserRepository userRepository;

    public ClubUserDirectory(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public List<User> findDisplayInfo(Collection<String> userIds) {
        if (userIds == null || userIds.isEmpty()) return List.of();
        return userRepository.findDisplayInfoByIdIn(userIds);
    }
}
