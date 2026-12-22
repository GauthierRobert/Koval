import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SegmentedComponent, SegmentedOption } from '../../../shared/segmented/segmented.component';
import { PromptListComponent } from '../prompt-list/prompt-list.component';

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

/** Step-by-step guide to connect an MCP client to Koval, per client type. */
@Component({
  selector: 'app-connect-guide',
  standalone: true,
  imports: [TranslatePipe, IconComponent, SegmentedComponent, PromptListComponent],
  templateUrl: './connect-guide.component.html',
  styleUrl: './connect-guide.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectGuideComponent {
  private copyTimer: ReturnType<typeof setTimeout> | undefined;

  readonly mcpUrl = input.required<string>();
  /** Off when the page already shows the questions to ask. */
  readonly withPrompts = input(true);

  readonly guides = CLIENT_GUIDES;
  readonly options: SegmentedOption<ClientId>[] = CLIENT_GUIDES.map((g) => ({
    value: g.id,
    label: g.labelKey,
  }));
  readonly selectedId = signal<ClientId>('claude');
  /** The snippet was just copied, cleared after a moment. */
  readonly copied = signal(false);

  readonly guide = computed(
    () => this.guides.find((g) => g.id === this.selectedId()) ?? this.guides[0],
  );
  readonly snippet = computed(() => this.guide().snippet(this.mcpUrl()));

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copyTimer));
  }

  select(id: ClientId): void {
    this.selectedId.set(id);
    this.copied.set(false);
  }

  copySnippet(): void {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(this.snippet()).then(
      () => {
        this.copied.set(true);
        clearTimeout(this.copyTimer);
        this.copyTimer = setTimeout(() => this.copied.set(false), 1800);
      },
      () => this.copied.set(false),
    );
  }
}
