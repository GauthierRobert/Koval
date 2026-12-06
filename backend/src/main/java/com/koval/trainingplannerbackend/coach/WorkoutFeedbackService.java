package com.koval.trainingplannerbackend.coach;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import com.koval.trainingplannerbackend.notification.NotificationService;
import com.koval.trainingplannerbackend.training.TrainingRepository;
import com.koval.trainingplannerbackend.training.model.Training;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * Athlete feedback on a scheduled workout (feeling, RPE, comment). Only the athlete the workout
 * belongs to writes it; their coaches read it through the schedule responses. The assigning
 * coach is notified the first time feedback is given.
 */
@Service
public class WorkoutFeedbackService {

    static final int MAX_COMMENT_LENGTH = 2_000;

    private final ScheduledWorkoutRepository scheduledWorkoutRepository;
    private final ScheduledWorkoutAccessService accessService;
    private final NotificationService notificationService;
    private final UserRepository userRepository;
    private final TrainingRepository trainingRepository;

    public WorkoutFeedbackService(ScheduledWorkoutRepository scheduledWorkoutRepository,
                                  ScheduledWorkoutAccessService accessService,
                                  NotificationService notificationService,
                                  UserRepository userRepository,
                                  TrainingRepository trainingRepository) {
        this.scheduledWorkoutRepository = scheduledWorkoutRepository;
        this.accessService = accessService;
        this.notificationService = notificationService;
        this.userRepository = userRepository;
        this.trainingRepository = trainingRepository;
    }

    /** Request body: every field is optional, but at least one must be given. */
    public record FeedbackRequest(String comment, Integer feeling, Integer rpe) {}

    /**
     * Create or replace the athlete's feedback on a scheduled workout.
     *
     * @throws ForbiddenOperationException when the caller is not the workout's athlete
     * @throws ValidationException         when the values are out of range or all empty
     */
    public ScheduledWorkout saveFeedback(String callerId, String scheduledWorkoutId, FeedbackRequest request) {
        ScheduledWorkout workout = accessService.requireAccessible(callerId, scheduledWorkoutId);
        if (!callerId.equals(workout.getAthleteId())) {
            throw new ForbiddenOperationException("Only the athlete can give feedback on this workout");
        }
        WorkoutFeedback feedback = validate(request);
        boolean firstFeedback = workout.getFeedback() == null;
        workout.setFeedback(feedback);
        ScheduledWorkout saved = scheduledWorkoutRepository.save(workout);
        if (firstFeedback) notifyCoach(saved);
        return saved;
    }

    static WorkoutFeedback validate(FeedbackRequest request) {
        if (request == null) throw new ValidationException("Feedback is required");
        String comment = request.comment() == null ? null : request.comment().strip();
        if (comment != null && comment.isEmpty()) comment = null;
        if (comment != null && comment.length() > MAX_COMMENT_LENGTH) {
            throw new ValidationException("Comment too long (max " + MAX_COMMENT_LENGTH + " chars)");
        }
        if (request.feeling() != null && (request.feeling() < 1 || request.feeling() > 5)) {
            throw new ValidationException("Feeling must be between 1 and 5");
        }
        if (request.rpe() != null && (request.rpe() < 1 || request.rpe() > 10)) {
            throw new ValidationException("RPE must be between 1 and 10");
        }
        if (comment == null && request.feeling() == null && request.rpe() == null) {
            throw new ValidationException("Give a feeling, an RPE or a comment");
        }
        return new WorkoutFeedback(comment, request.feeling(), request.rpe(), LocalDateTime.now());
    }

    private void notifyCoach(ScheduledWorkout workout) {
        String coachId = workout.getAssignedBy();
        if (coachId == null || coachId.equals(workout.getAthleteId())) return;

        String athleteName = userRepository.findById(workout.getAthleteId())
                .map(User::getDisplayName).orElse("An athlete");
        String trainingTitle = workout.getTrainingId() == null ? "a workout"
                : trainingRepository.findById(workout.getTrainingId()).map(Training::getTitle).orElse("a workout");

        notificationService.sendToUsers(
                List.of(coachId),
                "Workout feedback",
                athleteName + " left feedback on \"" + trainingTitle + "\"",
                Map.of("type", "WORKOUT_FEEDBACK",
                        "athleteId", workout.getAthleteId(),
                        "scheduledWorkoutId", workout.getId()));
    }
}
