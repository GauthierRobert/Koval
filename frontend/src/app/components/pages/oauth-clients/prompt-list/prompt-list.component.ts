import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

const PROMPT_KEYS = [
  'OAUTH_CLIENTS.PROMPT_ONBOARDING',
  'OAUTH_CLIENTS.PROMPT_WEEK',
  'OAUTH_CLIENTS.PROMPT_REVIEW',
] as const;

/** Questions to ask a connected assistant, copied with one tap. */
@Component({
  selector: 'app-prompt-list',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './prompt-list.component.html',
  styleUrl: './prompt-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PromptListComponent {
  private readonly translate = inject(TranslateService);
  private copyTimer: ReturnType<typeof setTimeout> | undefined;

  readonly promptKeys = PROMPT_KEYS;
  /** The last copied prompt, cleared after a moment. */
  readonly copiedKey = signal<string | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copyTimer));
  }

  copyPrompt(key: string): void {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(this.translate.instant(key)).then(
      () => {
        this.copiedKey.set(key);
        clearTimeout(this.copyTimer);
        this.copyTimer = setTimeout(() => this.copiedKey.set(null), 1800);
      },
      () => this.copiedKey.set(null),
    );
  }
}
