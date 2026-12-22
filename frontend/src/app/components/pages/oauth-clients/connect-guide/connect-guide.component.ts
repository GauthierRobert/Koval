import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SegmentedComponent, SegmentedOption } from '../../../shared/segmented/segmented.component';

type ClientId = 'claude' | 'code' | 'other';

interface ClientGuide {
  id: ClientId;
  labelKey: string;
  /** Instruction for step 1 (where to paste the snippet). */
  addKey: string;
  /** Instruction for step 2 (how the sign-in happens). */
  signInKey: string;
  snippet: (url: string) => string;
}

const CLIENT_GUIDES: readonly ClientGuide[] = [
  {
    id: 'claude',
    labelKey: 'OAUTH_CLIENTS.CLIENT_CLAUDE',
    addKey: 'OAUTH_CLIENTS.ADD_CLAUDE',
    signInKey: 'OAUTH_CLIENTS.SIGN_IN_CLAUDE',
    snippet: (url) => url,
  },
  {
    id: 'code',
    labelKey: 'OAUTH_CLIENTS.CLIENT_CODE',
    addKey: 'OAUTH_CLIENTS.ADD_CODE',
    signInKey: 'OAUTH_CLIENTS.SIGN_IN_CODE',
    snippet: (url) => `claude mcp add --transport http koval ${url}`,
  },
  {
    id: 'other',
    labelKey: 'OAUTH_CLIENTS.CLIENT_OTHER',
    addKey: 'OAUTH_CLIENTS.ADD_OTHER',
    signInKey: 'OAUTH_CLIENTS.SIGN_IN_OTHER',
    snippet: (url) => JSON.stringify({ mcpServers: { koval: { url } } }, null, 2),
  },
];

const PROMPT_KEYS = [
  'OAUTH_CLIENTS.PROMPT_ONBOARDING',
  'OAUTH_CLIENTS.PROMPT_WEEK',
  'OAUTH_CLIENTS.PROMPT_REVIEW',
] as const;

/** Step-by-step guide to connect an MCP client to Koval, per client type. */
@Component({
  selector: 'app-connect-guide',
  standalone: true,
  imports: [TranslatePipe, IconComponent, SegmentedComponent],
  templateUrl: './connect-guide.component.html',
  styleUrl: './connect-guide.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectGuideComponent {
  private readonly translate = inject(TranslateService);
  private copyTimer: ReturnType<typeof setTimeout> | undefined;

  readonly mcpUrl = input.required<string>();

  readonly guides = CLIENT_GUIDES;
  readonly options: SegmentedOption<ClientId>[] = CLIENT_GUIDES.map((g) => ({
    value: g.id,
    label: g.labelKey,
  }));
  readonly promptKeys = PROMPT_KEYS;
  readonly selectedId = signal<ClientId>('claude');
  /** Key of the last copied item ('snippet' or a prompt key), cleared after a moment. */
  readonly copiedKey = signal<string | null>(null);

  readonly guide = computed(
    () => this.guides.find((g) => g.id === this.selectedId()) ?? this.guides[0],
  );
  readonly snippet = computed(() => this.guide().snippet(this.mcpUrl()));

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copyTimer));
  }

  select(id: ClientId): void {
    this.selectedId.set(id);
    this.copiedKey.set(null);
  }

  copySnippet(): void {
    this.copy(this.snippet(), 'snippet');
  }

  copyPrompt(key: string): void {
    this.copy(this.translate.instant(key), key);
  }

  private copy(text: string, key: string): void {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(
      () => {
        this.copiedKey.set(key);
        clearTimeout(this.copyTimer);
        this.copyTimer = setTimeout(() => this.copiedKey.set(null), 1800);
      },
      () => this.copiedKey.set(null),
    );
  }
}
