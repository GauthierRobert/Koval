import { SimpleChange } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { ChatMessage } from '../../../../models/chat.models';
import { ChatComposerComponent } from './chat-composer.component';

const message = (content: string): ChatMessage => ({
  id: 'm1',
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

function startEditing(composer: ChatComposerComponent, msg: ChatMessage | null): void {
  const previous = composer.editing;
  composer.editing = msg;
  composer.ngOnChanges({ editing: new SimpleChange(previous, msg, previous === undefined) });
}

describe('ChatComposerComponent', () => {
  it('sends a trimmed new message and clears the draft', () => {
    const composer = new ChatComposerComponent();
    const send = vi.spyOn(composer.send, 'emit');
    composer.draft = '  hello  ';

    composer.submit();

    expect(send).toHaveBeenCalledWith('hello');
    expect(composer.draft).toBe('');
  });

  it('prefills the draft when editing and emits the edit on submit', () => {
    const composer = new ChatComposerComponent();
    const saveEdit = vi.spyOn(composer.saveEdit, 'emit');
    const send = vi.spyOn(composer.send, 'emit');

    startEditing(composer, message('typo'));
    expect(composer.draft).toBe('typo');

    composer.draft = 'fixed';
    composer.submit();

    expect(saveEdit).toHaveBeenCalledWith({ messageId: 'm1', content: 'fixed' });
    expect(send).not.toHaveBeenCalled();
  });

  it('cancels instead of saving an unchanged edit, and clears the draft when editing ends', () => {
    const composer = new ChatComposerComponent();
    const saveEdit = vi.spyOn(composer.saveEdit, 'emit');
    const cancel = vi.spyOn(composer.cancelEdit, 'emit');

    startEditing(composer, message('same'));
    composer.submit();
    expect(saveEdit).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();

    startEditing(composer, null);
    expect(composer.draft).toBe('');
  });

  it('Escape cancels an edit', () => {
    const composer = new ChatComposerComponent();
    const cancel = vi.spyOn(composer.cancelEdit, 'emit');
    startEditing(composer, message('x'));

    composer.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(cancel).toHaveBeenCalled();
  });
});
