package com.koval.trainingplannerbackend.chat;

import com.koval.trainingplannerbackend.auth.User;
import com.koval.trainingplannerbackend.auth.UserRepository;
import com.koval.trainingplannerbackend.chat.dto.ChatMessageResponse;
import com.koval.trainingplannerbackend.config.RequestRateLimiter;
import com.koval.trainingplannerbackend.config.exceptions.ForbiddenOperationException;
import com.koval.trainingplannerbackend.config.exceptions.RateLimitException;
import com.koval.trainingplannerbackend.config.exceptions.ValidationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ChatMessageServiceTest {

    private static final Instant CREATED = Instant.parse("2026-12-01T10:00:00Z");

    private ChatMessageRepository messageRepository;
    private ChatRoomMembershipRepository membershipRepository;
    private ChatAuthorizationService authorizationService;
    private ChatRoomService chatRoomService;
    private ChatSseBroadcaster broadcaster;
    private ChatMessageService service;

    @BeforeEach
    void setUp() {
        messageRepository = mock(ChatMessageRepository.class);
        membershipRepository = mock(ChatRoomMembershipRepository.class);
        authorizationService = mock(ChatAuthorizationService.class);
        chatRoomService = mock(ChatRoomService.class);
        broadcaster = mock(ChatSseBroadcaster.class);
        UserRepository userRepository = mock(UserRepository.class);
        service = new ChatMessageService(messageRepository, membershipRepository, authorizationService,
                chatRoomService, broadcaster, mock(ChatNotificationService.class), userRepository,
                new RequestRateLimiter());

        User alice = new User();
        alice.setId("alice");
        alice.setDisplayName("Alice");
        when(userRepository.findDisplayInfoByIdIn(anyList())).thenReturn(List.of(alice));
        when(messageRepository.save(any(ChatMessage.class))).thenAnswer(inv -> {
            ChatMessage m = inv.getArgument(0);
            if (m.getId() == null) m.setId("new-id");
            return m;
        });
        when(membershipRepository.findByRoomIdAndActiveTrue("room"))
                .thenReturn(List.of(member("alice"), member("bob")));
    }

    @Test
    void edit_ownMessage_updatesContentSetsEditedAtAndBroadcastsToMembers() {
        when(messageRepository.findById("m1")).thenReturn(Optional.of(message("alice", false)));
        ChatRoom room = new ChatRoom();
        room.setId("room");
        room.setLastMessageAt(CREATED);
        when(authorizationService.requireRoom("room")).thenReturn(room);

        ChatMessageResponse response = service.edit("alice", "m1", "fixed typo");

        assertThat(response.content()).isEqualTo("fixed typo");
        assertThat(response.editedAt()).isNotNull();
        verify(authorizationService).requireRoomAccess("alice", "room");
        verify(chatRoomService).updateLastMessage("room", CREATED, "fixed typo", "alice");
        verify(broadcaster).broadcast(eq(List.of("alice", "bob")), eq("chat_message_updated"), eq(response));
    }

    @Test
    void edit_someoneElsesMessage_isForbidden() {
        when(messageRepository.findById("m1")).thenReturn(Optional.of(message("bob", false)));

        assertThatThrownBy(() -> service.edit("alice", "m1", "hijack"))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(messageRepository, never()).save(any());
    }

    @Test
    void edit_deletedMessage_isRejected() {
        when(messageRepository.findById("m1")).thenReturn(Optional.of(message("alice", true)));

        assertThatThrownBy(() -> service.edit("alice", "m1", "revive"))
                .isInstanceOf(ValidationException.class);
        verify(messageRepository, never()).save(any());
    }

    @Test
    void edit_blankContent_isRejected() {
        assertThatThrownBy(() -> service.edit("alice", "m1", "  "))
                .isInstanceOf(ValidationException.class);
    }

    @Test
    void post_overRateLimit_isThrottled() {
        for (int i = 0; i < ChatMessageService.MAX_POSTS_PER_WINDOW; i++) {
            service.post("alice", "room", "msg " + i, null);
        }

        assertThatThrownBy(() -> service.post("alice", "room", "one too many", null))
                .isInstanceOf(RateLimitException.class);
        verify(messageRepository, times(ChatMessageService.MAX_POSTS_PER_WINDOW)).save(any());
    }

    @Test
    void post_retryWithKnownNonce_isNotCountedAgainstTheLimit() {
        when(messageRepository.findFirstByRoomIdAndClientNonce(eq("room"), anyString()))
                .thenReturn(Optional.of(message("alice", false)));

        for (int i = 0; i <= ChatMessageService.MAX_POSTS_PER_WINDOW; i++) {
            service.post("alice", "room", "same", "nonce-1");
        }

        verify(messageRepository, never()).save(any());
    }

    private static ChatMessage message(String senderId, boolean deleted) {
        ChatMessage m = new ChatMessage();
        m.setId("m1");
        m.setRoomId("room");
        m.setSenderId(senderId);
        m.setContent("original");
        m.setCreatedAt(CREATED);
        m.setDeleted(deleted);
        m.setType(ChatMessageType.TEXT);
        return m;
    }

    private static ChatRoomMembership member(String userId) {
        ChatRoomMembership m = new ChatRoomMembership();
        m.setUserId(userId);
        m.setActive(true);
        return m;
    }
}
