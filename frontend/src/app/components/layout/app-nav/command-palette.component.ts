import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
  afterNextRender,
  Injector,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { A11yModule } from '@angular/cdk/a11y';
import { map } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { ShellUiService } from '../../../services/shell-ui.service';
import { ThemeService } from '../../../services/theme.service';
import { NavIconComponent } from './nav-icon.component';
import { ACCOUNT_ITEMS, NavIconName, navItemsFor } from './nav-config';

interface PaletteEntry {
  id: string;
  label: string;
  hint: string;
  icon: NavIconName;
  haystack: string;
  run: () => void;
}

/**
 * ⌘K / Ctrl+K command palette: jump to any page or run a quick action
 * without hunting through menus.
 */
@Component({
  selector: 'app-command-palette',
  standalone: true,
  imports: [TranslateModule, NavIconComponent, A11yModule],
  templateUrl: './command-palette.component.html',
  styleUrl: './command-palette.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteComponent {
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly auth = inject(AuthService);
  private readonly theme = inject(ThemeService);
  private readonly injector = inject(Injector);
  readonly shell = inject(ShellUiService);

  private readonly input = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly open = toSignal(this.shell.paletteOpen$, { initialValue: false });
  private readonly isCoach = toSignal(this.auth.isCoach$, { initialValue: false });
  /** Re-evaluate labels when the language changes. */
  private readonly lang = toSignal(this.translate.onLangChange.pipe(map((e) => e.lang)), {
    initialValue: this.translate.currentLang,
  });

  readonly query = signal('');
  readonly activeIndex = signal(0);

  private readonly entries = computed<PaletteEntry[]>(() => {
    this.lang();
    const t = (k: string) => this.translate.instant(k) as string;
    const pages = [...navItemsFor(this.isCoach()), ...ACCOUNT_ITEMS].map<PaletteEntry>((item) => ({
      id: 'nav:' + item.id,
      label: t(item.labelKey),
      hint: t('NAV.PALETTE_HINT_PAGE'),
      icon: item.icon,
      haystack: `${t(item.labelKey)} ${item.keywords ?? ''} ${item.route}`.toLowerCase(),
      run: () => this.router.navigateByUrl(item.route),
    }));
    const actions: PaletteEntry[] = [
      {
        id: 'act:new-workout',
        label: t('NAV.ACTION_NEW_WORKOUT'),
        hint: t('NAV.PALETTE_HINT_ACTION'),
        icon: 'plus',
        haystack: 'new create workout training builder',
        run: () => this.router.navigateByUrl('/trainings/new'),
      },
      {
        id: 'act:theme',
        label: t('NAV.ACTION_TOGGLE_THEME'),
        hint: t('NAV.PALETTE_HINT_ACTION'),
        icon: 'moon',
        haystack: 'theme dark light mode appearance',
        run: () => this.theme.toggle(),
      },
      {
        id: 'act:settings',
        label: t('NAV.SETTINGS'),
        hint: t('NAV.PALETTE_HINT_ACTION'),
        icon: 'settings',
        haystack: 'settings preferences profile account',
        run: () => this.auth.toggleSettings(),
      },
    ];
    return [...actions.slice(0, 1), ...pages, ...actions.slice(1)];
  });

  readonly results = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.entries();
    if (!q) return all;
    const terms = q.split(/\s+/);
    return all.filter((e) => terms.every((term) => e.haystack.includes(term)));
  });

  constructor() {
    // Focus the input each time the palette opens.
    this.shell.paletteOpen$.pipe(takeUntilDestroyed()).subscribe((isOpen) => {
      if (!isOpen) return;
      this.query.set('');
      this.activeIndex.set(0);
      afterNextRender(() => this.input()?.nativeElement.focus(), { injector: this.injector });
    });
  }

  onQuery(value: string): void {
    this.query.set(value);
    this.activeIndex.set(0);
  }

  onKeydown(event: KeyboardEvent): void {
    const count = this.results().length;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex.set(count ? (this.activeIndex() + 1) % count : 0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.set(count ? (this.activeIndex() - 1 + count) % count : 0);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const entry = this.results()[this.activeIndex()];
      if (entry) this.select(entry);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.shell.closePalette();
    }
  }

  select(entry: PaletteEntry): void {
    this.shell.closePalette();
    entry.run();
  }
}
