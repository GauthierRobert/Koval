import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ChatSseService } from '../../../services/chat-sse.service';
import { EmbeddedChatComponent } from '../embedded-chat/embedded-chat.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';

/**
 * One-to-one conversation with another user (e.g. a coach with one of their athletes), in a
 * dialog. Opens the DIRECT room (created on first use) and the live chat stream while open.
 */
@Component({
  selector: 'app-direct-message-modal',
  standalone: true,
  imports: [TranslatePipe, ModalShellComponent, EmbeddedChatComponent],
  template: `
    <app-modal-shell
      [title]="'CHAT.DM_TITLE' | translate: { name: displayName }"
      size="md"
      mobile="fullscreen"
      flush
      unsaved="typed"
      (closed)="closed.emit()"
    >
      <div class="dm-body">
        <app-embedded-chat scope="DIRECT" [refId]="userId" />
      </div>
    </app-modal-shell>
  `,
  styles: [
    `
      .dm-body {
        display: flex;
        flex-direction: column;
        height: min(70vh, 640px);
      }
      .dm-body app-embedded-chat {
        flex: 1;
        min-height: 0;
      }
      @media (max-width: 768px) {
        .dm-body {
          height: 100%;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DirectMessageModalComponent implements OnInit, OnDestroy {
  @Input({ required: true }) userId!: string;
  @Input() displayName = '';
  @Output() closed = new EventEmitter<void>();

  private readonly sse = inject(ChatSseService);

  ngOnInit(): void {
    this.sse.connect();
  }

  ngOnDestroy(): void {
    this.sse.disconnect();
  }
}
