package com.koval.trainingplannerbackend.chat;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.chat.dto.ChatMessageResponse;
import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.ResourceNotFoundException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
public class ChatMessageService {

    static final String EVENT_MESSAGE = "chat_message";
    static final String EVENT_MESSAGE_UPDATED = "chat_message_updated";

    /** Posting limit per user, across rooms: generous for a conversation, stops scripted flooding. */
    static final int MAX_POSTS_PER_WINDOW = 30;
    static final Duration POST_WINDOW = Duration.ofMinutes(1);
    private static final String POST_RATE_BUCKET = "chat-post";

    private static final int MAX_MESSAGE_LENGTH = 4000;
    private static final int PREVIEW_LENGTH = 120;
    private static final int DEFAULT_PAGE_SIZE = 50;
    private static final int MAX_PAGE_SIZE = 100;

    private final ChatMessageRepository messageRepository;
    private final ChatRoomMembershipRepository membershipRepository;
    private final ChatAuthorizationService authorizationService;
    private final ChatRoomService chatRoomService;
    private final ChatSseBroadcaster broadcaster;
    private final ChatNotificationService chatNotificationService;
    private final UserRepository userRepository;
    private final RequestRateLimiter rateLimiter;

    public ChatMessageService(ChatMessageRepository messageRepository,
                              ChatRoomMembershipRepository membershipRepository,
                              ChatAuthorizationService authorizationService,
                              ChatRoomService chatRoomService,
                              ChatSseBroadcaster broadcaster,
                              ChatNotificationService chatNotificationService,
                              UserRepository userRepository,
                              RequestRateLimiter rateLimiter) {
        this.messageRepository = messageRepository;
        this.membershipRepository = membershipRepository;
        this.authorizationService = authorizationService;
        this.chatRoomService = chatRoomService;
        this.broadcaster = broadcaster;
        this.chatNotificationService = chatNotificationService;
        this.userRepository = userRepository;
        this.rateLimiter = rateLimiter;
    }

    @Transactional
    public ChatMessageResponse post(String userId, String roomId, String content, String clientNonce) {
        validateContent(content);
        authorizationService.requireRoomAccess(userId, roomId);

        // Idempotent retry: if a message with the same nonce already exists in this room, return it
        // (before the rate limit, so a client retrying a lost response is never throttled).
        if (clientNonce != null && !clientNonce.isBlank()) {
            Optional<ChatMessage> dup = messageRepository.findFirstByRoomIdAndClientNonce(roomId, clientNonce);
            if (dup.isPresent()) {
                return toResponse(dup.get(), lookupDisplayNames(List.of(dup.get().getSenderId())));
            }
        }

        rateLimiter.check(POST_RATE_BUCKET, userId, MAX_POSTS_PER_WINDOW, POST_WINDOW);

        ChatMessage msg = new ChatMessage();
        msg.setRoomId(roomId);
        msg.setSenderId(userId);
        msg.setContent(content);
        msg.setCreatedAt(Instant.now());
        msg.setDeleted(false);
        msg.setClientNonce(clientNonce);
        msg.setType(ChatMessageType.TEXT);
        msg = messageRepository.save(msg);

        ChatRoom room = chatRoomService.updateLastMessage(roomId, msg.getCreatedAt(), preview(content), userId)
                .orElse(null);

        ChatMessageResponse response = toResponse(msg, lookupDisplayNames(List.of(userId)));

        // Fan out via SSE to all active members (including the sender — simplifies client sync).
        List<ChatRoomMembership> members = membershipRepository.findByRoomIdAndActiveTrue(roomId);
        broadcaster.broadcast(memberIds(members), EVENT_MESSAGE, response);

        // Push notification for members who aren't connected via SSE (async dispatch).
        chatNotificationService.notifyNewMessage(response, members, room);

        return response;
    }

    /**
     * Replace the text of one of the caller's own messages. Deleted and system messages cannot be
     * edited, and the caller must still be an active member of the room.
     */
    @Transactional
    public ChatMessageResponse edit(String userId, String messageId, String content) {
        validateContent(content);
        ChatMessage msg = messageRepository.findById(messageId)
                .orElseThrow(() -> new ResourceNotFoundException("Message not found"));
        if (!Objects.equals(msg.getSenderId(), userId)) {
            throw new ForbiddenOperationException("Only the sender can edit a message");
        }
        if (Boolean.TRUE.equals(msg.getDeleted())) {
            throw new ValidationException("A deleted message cannot be edited", "CHAT_MESSAGE_DELETED");
        }
        if (msg.getType() == ChatMessageType.SYSTEM) {
            throw new ValidationException("System messages cannot be edited", "CHAT_MESSAGE_NOT_EDITABLE");
        }
        authorizationService.requireRoomAccess(userId, msg.getRoomId());

        if (!content.equals(msg.getContent())) {
            msg.setContent(content);
            msg.setEditedAt(Instant.now());
            msg = messageRepository.save(msg);
            refreshRoomPreviewIfLatest(msg);
        }

        ChatMessageResponse response = toResponse(msg, lookupDisplayNames(List.of(userId)));
        broadcastUpdate(response);
        return response;
    }

    public List<ChatMessageResponse> getPage(String userId, String roomId, Instant before, Integer sizeParam) {
        authorizationService.requireRoomAccess(userId, roomId);

        int size = sizeParam == null || sizeParam <= 0 ? DEFAULT_PAGE_SIZE : Math.min(sizeParam, MAX_PAGE_SIZE);
        List<ChatMessage> page;
        if (before == null) {
            page = messageRepository.findByRoomIdOrderByCreatedAtDesc(roomId, PageRequest.of(0, size));
        } else {
            page = messageRepository.findByRoomIdAndCreatedAtLessThanOrderByCreatedAtDesc(
                    roomId, before, PageRequest.of(0, size));
        }

        // Batch user lookup for sender display names.
        List<String> senderIds = page.stream().map(ChatMessage::getSenderId).distinct().toList();
        Map<String, User> users = lookupDisplayNames(senderIds);

        // Return oldest-first so the frontend can append on infinite-scroll without reversing.
        List<ChatMessageResponse> out = page.stream()
                .map(m -> toResponse(m, users))
                .collect(Collectors.toCollection(ArrayList::new));
        Collections.reverse(out);
        return out;
    }

    @Transactional
    public void softDelete(String userId, String messageId) {
        ChatMessage msg = messageRepository.findById(messageId)
                .orElseThrow(() -> new ResourceNotFoundException("Message not found"));
        if (!msg.getSenderId().equals(userId)) {
            throw new ForbiddenOperationException("Only the sender can delete a message");
        }
        msg.setDeleted(true);
        msg.setContent("");
        msg = messageRepository.save(msg);
        broadcastUpdate(toResponse(msg, lookupDisplayNames(List.of(userId))));
    }

    private void validateContent(String content) {
        if (content == null || content.isBlank()) {
            throw new ValidationException("Message content cannot be empty");
        }
        if (content.length() > MAX_MESSAGE_LENGTH) {
            throw new ValidationException("Message too long (max " + MAX_MESSAGE_LENGTH + ")");
        }
    }

    /** Keep the room list preview in sync when the edited message is the room's latest one. */
    private void refreshRoomPreviewIfLatest(ChatMessage msg) {
        ChatRoom room = authorizationService.requireRoom(msg.getRoomId());
        if (Objects.equals(room.getLastMessageAt(), msg.getCreatedAt())) {
            chatRoomService.updateLastMessage(room.getId(), msg.getCreatedAt(), preview(msg.getContent()),
                    msg.getSenderId());
        }
    }

    /** Edits and deletions reach open clients live; no push notification for them. */
    private void broadcastUpdate(ChatMessageResponse response) {
        List<ChatRoomMembership> members = membershipRepository.findByRoomIdAndActiveTrue(response.roomId());
        broadcaster.broadcast(memberIds(members), EVENT_MESSAGE_UPDATED, response);
    }

    private static List<String> memberIds(List<ChatRoomMembership> members) {
        return members.stream().map(ChatRoomMembership::getUserId).toList();
    }

    private static String preview(String content) {
        return content.length() > PREVIEW_LENGTH ? content.substring(0, PREVIEW_LENGTH) : content;
    }

    private Map<String, User> lookupDisplayNames(List<String> userIds) {
        if (userIds.isEmpty()) return Map.of();
        // Only displayName/profilePicture are read: projected lookup.
        return userRepository.findDisplayInfoByIdIn(userIds).stream()
                .collect(Collectors.toMap(User::getId, u -> u));
    }

    private ChatMessageResponse toResponse(ChatMessage m, Map<String, User> users) {
        User sender = users.get(m.getSenderId());
        boolean deleted = Boolean.TRUE.equals(m.getDeleted());
        return new ChatMessageResponse(
                m.getId(),
                m.getRoomId(),
                m.getSenderId(),
                sender != null ? sender.getDisplayName() : m.getSenderId(),
                sender != null ? sender.getProfilePicture() : null,
                deleted ? "" : m.getContent(),
                m.getCreatedAt(),
                m.getEditedAt(),
                deleted,
                m.getType()
        );
    }
}
