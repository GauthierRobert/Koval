import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ChatMessage } from '../../../../models/chat.models';
import { IconComponent } from '../../icon/icon.component';

export interface ChatMessageEdit {
  messageId: string;
  content: string;
}

const joinDrafts = (...parts: string[]) => parts.filter(Boolean).join('\n');

/**
 * Message composer of a chat room. Sends new messages, or — while {@link editing} is set — edits
 * that message in place (Enter saves, Escape cancels).
 */
@Component({
  selector: 'app-chat-composer',
  standalone: true,
  imports: [FormsModule, TranslatePipe, IconComponent],
  templateUrl: './chat-composer.component.html',
  styleUrl: './chat-composer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComposerComponent implements OnChanges {
  @Input() sending = false;
  @Input() editing: ChatMessage | null = null;

  @Output() send = new EventEmitter<string>();
  @Output() saveEdit = new EventEmitter<ChatMessageEdit>();
  @Output() cancelEdit = new EventEmitter<void>();

  private readonly cdr = inject(ChangeDetectorRef);

  draft = '';
  /** What was being written when an edit started; it comes back afterwards. */
  private unsent = '';

  @ViewChild('input') private readonly input?: ElementRef<HTMLTextAreaElement>;

  ngOnChanges(changes: SimpleChanges): void {
    const change = changes['editing'];
    if (!change) return;
    if (this.editing) {
      if (!change.previousValue) this.unsent = this.draft;
      this.draft = this.editing.content;
    } else if (change.previousValue) {
      this.draft = this.unsent;
      this.unsent = '';
    } else return;
    // The text to change is here, not where the "edit" button was; afterwards, typing goes on.
    this.input?.nativeElement.focus();
  }

  submit(): void {
    const text = this.draft.trim();
    if (!text) return;
    if (this.editing) {
      if (text !== this.editing.content) {
        this.saveEdit.emit({ messageId: this.editing.id, content: text });
      } else {
        this.cancelEdit.emit();
      }
      return;
    }
    if (this.sending) return;
    this.send.emit(text);
    this.draft = '';
  }

  /** The message did not leave: its text comes back, before anything typed since. */
  giveBack(text: string): void {
    if (this.editing) this.unsent = joinDrafts(text, this.unsent);
    else this.draft = joinDrafts(text, this.draft);
    this.cdr.markForCheck();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.submit();
    } else if (event.key === 'Escape' && this.editing) {
      event.preventDefault();
      event.stopPropagation();
      this.cancelEdit.emit();
    }
  }
}
