package com.koval.trainingplannerbackend.club.feed.broker;

import com.google.cloud.pubsub.v1.Publisher;
import com.google.pubsub.v1.ProjectSubscriptionName;
import com.google.pubsub.v1.TopicName;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.ImportRuntimeHints;
import org.springframework.context.annotation.Lazy;

import java.io.IOException;
import java.util.UUID;

/**
 * Pub/Sub wiring for the club feed fan-out. Nothing here talks to Pub/Sub while the context starts:
 * the publisher is created on the first published event and the per-instance subscription is
 * created by {@link PubSubFeedConsumer} once the application is ready, so a cold start on Cloud Run
 * does not wait for Google API calls.
 */
@Configuration
@ConditionalOnProperty(name = "club-feed.broker.type", havingValue = "pubsub")
@ImportRuntimeHints(PubSubNativeHints.class)
public class PubSubFeedConfig {

    private final String projectId;
    private final String topicId;

    public PubSubFeedConfig(@Value("${club-feed.broker.pubsub.project-id}") String projectId,
                            @Value("${club-feed.broker.pubsub.topic:club-feed-events}") String topicId) {
        this.projectId = projectId;
        this.topicId = topicId;
    }

    @Bean
    TopicName clubFeedTopicName() {
        return TopicName.of(projectId, topicId);
    }

    /** Created on first use (see {@link PubSubFeedPublisher}): building it resolves credentials. */
    @Bean
    @Lazy
    Publisher clubFeedPublisher(TopicName clubFeedTopicName) throws IOException {
        return Publisher.newBuilder(clubFeedTopicName).build();
    }

    /** Name of this instance's ephemeral fan-out subscription (created by {@link PubSubFeedConsumer}). */
    @Bean
    ProjectSubscriptionName clubFeedSubscriptionName() {
        return ProjectSubscriptionName.of(projectId, "club-feed-" + UUID.randomUUID().toString().substring(0, 8));
    }
}
