package com.koval.trainingplannerbackend.chat;

import java.io.Serializable;
import java.util.List;

/**
 * A chat SSE event relayed between instances: every instance pushes {@code payloadJson} to the
 * local streams it holds for {@code userIds}.
 */
public record ChatBroadcastMessage(
        List<String> userIds,
        String eventName,
        String payloadJson
) implements Serializable {}
