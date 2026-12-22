import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChatMessage, ChatRoomDetail } from '../../../models/chat.models';
import { ChatMessageListComponent } from './chat-message-list.component';

const message = (id: string, content: string): ChatMessage => ({
  id,
  roomId: 'room',
  senderId: 'me',
  senderDisplayName: 'Me',
  senderProfilePicture: null,
  content,
  createdAt: '2026-12-01T10:00:00',
  editedAt: null,
  deleted: false,
  type: 'TEXT',
});

describe('ChatMessageListComponent, sending', () => {
  let fixture: ComponentFixture<ChatMessageListComponent>;
  const field = () => fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;

  const send = async (text: string) => {
    fixture.componentInstance.onSend(text);
    fixture.componentRef.setInput('sending', true);
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const finish = async (messages: ChatMessage[]) => {
    fixture.componentRef.setInput('messages', messages);
    fixture.componentRef.setInput('sending', false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    // jsdom has no layout, so no scrolling either.
    Element.prototype.scrollTo ??= () => undefined;
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(ChatMessageListComponent);
    fixture.componentRef.setInput('currentUserId', 'me');
    fixture.componentRef.setInput('roomDetail', {
      id: 'room',
      title: 'Club',
      currentUserIsMember: true,
    } as ChatRoomDetail);
    fixture.componentRef.setInput('messages', [message('m1', 'Hello')]);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('gives the text back when the message did not leave, even if it was said before', async () => {
    await send('Hello');
    await finish([message('m1', 'Hello')]);
    expect(field().value).toBe('Hello');
  });

  it('leaves the field empty once the message is in the list', async () => {
    await send('Hello');
    await finish([message('m1', 'Hello'), message('m2', 'Hello')]);
    expect(field().value).toBe('');
  });
});
