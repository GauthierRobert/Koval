import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { ChatMessage, ChatRoomDetail, ChatRoomScope, ChatRoomSummary } from '../models/chat.models';
import { generateNonce } from '../utils/chat-message.utils';

/** What the caller changed about their own place in a room. */
export interface RoomMembershipChange {
  roomId: string;
  currentUserIsMember?: boolean;
  currentUserMuted?: boolean;
}

/**
 * HTTP client for the chat REST API. Keeps no state; it only tells when the caller joined, left or
 * muted a room, because the answers of those requests are empty.
 *
 * Consumed only by {@link ClubChatTabComponent} (rooms list for last-message
 * previews) and {@link EmbeddedChatComponent} (isolated per-room state), which
 * is shown in the club detail page and in the coach's direct-message dialog.
 * Chat is opened on demand: do not import this service from app boot, layout,
 * or any other route.
 */
@Injectable({ providedIn: 'root' })
export class ChatApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/chat`;

  private readonly membershipSubject = new Subject<RoomMembershipChange>();
  /** Emits once the server accepted a join, a leave or a mute. */
  readonly membershipChanged$ = this.membershipSubject.asObservable();

  getRooms(): Observable<ChatRoomSummary[]> {
    return this.http.get<ChatRoomSummary[]>(`${this.base}/rooms`);
  }

  getRoom(roomId: string): Observable<ChatRoomDetail> {
    return this.http.get<ChatRoomDetail>(`${this.base}/rooms/${roomId}`);
  }

  getMessages(roomId: string, before?: string): Observable<ChatMessage[]> {
    let url = `${this.base}/rooms/${roomId}/messages`;
    if (before) url += `?before=${encodeURIComponent(before)}`;
    return this.http.get<ChatMessage[]>(url);
  }

  postMessage(roomId: string, content: string): Observable<ChatMessage> {
    return this.http.post<ChatMessage>(`${this.base}/rooms/${roomId}/messages`, {
      content,
      clientNonce: generateNonce(),
    });
  }

  editMessage(messageId: string, content: string): Observable<ChatMessage> {
    return this.http.patch<ChatMessage>(`${this.base}/messages/${messageId}`, { content });
  }

  deleteMessage(messageId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/messages/${messageId}`);
  }

  joinRoom(roomId: string): Observable<void> {
    return this.http
      .post<void>(`${this.base}/rooms/${roomId}/join`, {})
      .pipe(tap(() => this.membershipSubject.next({ roomId, currentUserIsMember: true })));
  }

  leaveRoom(roomId: string): Observable<void> {
    return this.http
      .post<void>(`${this.base}/rooms/${roomId}/leave`, {})
      .pipe(tap(() => this.membershipSubject.next({ roomId, currentUserIsMember: false })));
  }

  setMuted(roomId: string, muted: boolean): Observable<void> {
    return this.http
      .post<void>(`${this.base}/rooms/${roomId}/mute`, { muted })
      .pipe(tap(() => this.membershipSubject.next({ roomId, currentUserMuted: muted })));
  }

  markRead(roomId: string): Observable<void> {
    return this.http.post<void>(`${this.base}/rooms/${roomId}/read`, {});
  }

  createDirect(otherUserId: string): Observable<ChatRoomDetail> {
    return this.http.post<ChatRoomDetail>(`${this.base}/rooms/direct`, { otherUserId });
  }

  findByParent(
    scope: ChatRoomScope,
    clubId: string,
    refId?: string,
    title?: string,
  ): Observable<ChatRoomDetail> {
    let url = `${this.base}/rooms/by-parent?scope=${scope}&clubId=${encodeURIComponent(clubId)}`;
    if (refId) url += `&refId=${encodeURIComponent(refId)}`;
    if (title) url += `&title=${encodeURIComponent(title)}`;
    return this.http.get<ChatRoomDetail>(url);
  }
}
