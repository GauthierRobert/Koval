import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  output,
  signal,
  viewChild,
  afterNextRender,
  Injector,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { A11yModule } from '@angular/cdk/a11y';
import { AuthService } from '../../../services/auth.service';
import { ClubService } from '../../../services/club.service';
import { BluetoothService } from '../../../services/bluetooth.service';
import { ShellUiService } from '../../../services/shell-ui.service';
import { ThemeService } from '../../../services/theme.service';
import { switchLanguage } from '../../../utils/locale.util';
import { ModalStackService } from '../../shared/modal-shell/modal-stack.service';
import { CloseOnEscapeDirective } from '../../shared/close-on-escape/close-on-escape.directive';
import { NavIconComponent } from './nav-icon.component';
import { PaletteContentService } from './palette-content.service';
import {
  ACCOUNT_ITEMS,
  NAV_GROUPS,
  NavIconName,
  NavItem,
  navItemsFor,
  PALETTE_ITEMS,
} from './nav-config';

/** Lowercase without accents, so "seances" finds "Séances". */
const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Workouts and athletes listed for one search; typing more narrows them down. */
const MAX_OWN = 12;

interface PaletteEntry {
  id: string;
  label: string;
  hint: string;
  icon: NavIconName;
  /** Extra words to match on, besides the label and the hint. */
  keywords: string;
  run: () => void;
}

/**
 * ⌘K / Ctrl+K command palette: jump to any page or run a quick action
 * without hunting through menus.
 */
@Component({
  selector: 'app-command-palette',
  standalone: true,
  imports: [TranslatePipe, NavIconComponent, A11yModule, CloseOnEscapeDirective],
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
  private readonly clubs = inject(ClubService);
  private readonly bluetooth = inject(BluetoothService);
  private readonly content = inject(PaletteContentService);
  private readonly modals = inject(ModalStackService);
  readonly shell = inject(ShellUiService);

  readonly notifications = output<void>();
  readonly connectedApps = output<void>();
  readonly memberships = output<void>();

  private readonly input = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly open = toSignal(this.shell.paletteOpen$, { initialValue: false });
  private readonly isCoach = toSignal(this.auth.isCoach$, { initialValue: false });
  private readonly userClubs = toSignal(this.clubs.userClubs$, { initialValue: null });
  /** Re-evaluate labels when the language changes. */
  private readonly lang = this.translate.currentLang;

  readonly query = signal('');
  readonly activeIndex = signal(0);

  private readonly entries = computed<PaletteEntry[]>(() => {
    this.lang();
    const t = (k: string) => this.translate.instant(k) as string;
    const page = (item: NavItem, hintKey: string | null | undefined): PaletteEntry => ({
      id: 'nav:' + item.id,
      label: t(item.labelKey),
      hint: hintKey ? t(hintKey) : '',
      icon: item.icon,
      keywords: `${item.keywords ?? ''} ${item.route}`,
      run: () => this.router.navigateByUrl(item.route),
    });
    const groupKey = (item: NavItem) => NAV_GROUPS.find((g) => g.id === item.group)?.labelKey;
    const action = (
      id: string,
      labelKey: string,
      icon: NavIconName,
      keywords: string,
      run: () => void,
    ): PaletteEntry => ({
      id: 'act:' + id,
      label: t(labelKey),
      hint: t('NAV.PALETTE_HINT_ACTION'),
      icon,
      keywords,
      run,
    });
    const account = 'NAV.PALETTE_HINT_ACCOUNT';
    return [
      action('new-workout', 'NAV.ACTION_NEW_WORKOUT', 'plus', 'new create training builder', () =>
        this.router.navigateByUrl('/trainings/new'),
      ),
      ...[...navItemsFor(this.isCoach()), ...PALETTE_ITEMS].map((i) => page(i, groupKey(i))),
      ...(this.userClubs() ?? []).map<PaletteEntry>((club) => ({
        id: 'club:' + club.id,
        label: club.name,
        hint: t('NAV.CLUBS'),
        icon: 'users',
        keywords: 'club team',
        run: () => this.router.navigate(['/clubs', club.id]),
      })),
      ...ACCOUNT_ITEMS.map((i) => page(i, account)),
      {
        ...action(
          'settings',
          'NAV.SETTINGS',
          'settings',
          'preferences theme language role langue apparence reglages',
          () => this.auth.toggleSettings(true),
        ),
        hint: t(account),
      },
      {
        ...action(
          'connected-apps',
          'NAV.CONNECTED_APPS',
          'link',
          'strava garmin polar suunto coros wahoo zwift nolio sync import watch montre importer synchroniser',
          () => this.connectedApps.emit(),
        ),
        hint: t(account),
      },
      {
        ...action(
          'memberships',
          'NAV.MEMBERSHIPS',
          'id-card',
          'join leave invite code group coach member rejoindre quitter invitation',
          () => this.memberships.emit(),
        ),
        hint: t(account),
      },
      {
        ...action(
          'notifications',
          'NAV.NOTIFICATIONS',
          'bell',
          'alerts unread inbox alertes reminder rappel',
          () => this.notifications.emit(),
        ),
        hint: t(account),
      },
      {
        // Says who to write to and how to have the account deleted.
        ...action(
          'privacy',
          'PAGE_TITLES.PRIVACY',
          'id-card',
          'help support contact email delete account data gdpr aide supprimer compte donnees rgpd',
          () => this.router.navigateByUrl('/privacy'),
        ),
        hint: t(account),
      },
      action('theme', 'NAV.ACTION_TOGGLE_THEME', 'moon', 'theme dark light mode appearance', () =>
        this.theme.toggle(),
      ),
      action(
        'language',
        'NAV.SWITCH_LANGUAGE',
        'globe',
        'language langue english french',
        () =>
          void this.modals
            .whenSettled() // the reload would be cancelled by the search leaving the history
            .then(() => switchLanguage(this.translate.getCurrentLang() === 'fr' ? 'en' : 'fr')),
      ),
      action(
        'devices',
        'NAV.ACTION_DEVICES',
        'heart',
        'bluetooth devices sensors power meter heart rate strap cadence appareil capteur',
        () => this.bluetooth.toggleDeviceManager(true),
      ),
      action(
        'logout',
        'NAV.LOGOUT',
        'logout',
        'log out logout sign out deconnexion se deconnecter',
        () => void this.auth.logout(),
      ),
    ];
  });

  /** The user's own workouts and athletes: only for a search, the list before it is for pages. */
  private readonly ownEntries = computed<PaletteEntry[]>(() => {
    this.lang();
    return this.content.entries().map((item) => ({
      id: item.id,
      label: item.label,
      hint: this.translate.instant(item.hintKey) as string,
      icon: item.icon,
      keywords: '',
      run: () => this.router.navigate(item.commands, { queryParams: item.queryParams }),
    }));
  });

  /**
   * Entries matching every typed word; those whose name starts with the query come first. The
   * user's own things are matched by name only: "workout" must not list the whole library.
   */
  readonly results = computed(() => {
    const q = fold(this.query().trim());
    const all = this.entries();
    if (!q) return all;
    const terms = q.split(/\s+/);
    const rank = (e: PaletteEntry): number => {
      const label = fold(e.label);
      if (label.startsWith(q)) return 0;
      if (terms.every((term) => label.includes(term))) return 1;
      return 2;
    };
    const matching = (entries: PaletteEntry[], text: (e: PaletteEntry) => string) =>
      entries
        .filter((e) => {
          const words = fold(text(e));
          return terms.every((term) => words.includes(term));
        })
        .sort((a, b) => rank(a) - rank(b));
    return [
      ...matching(all, (e) => `${e.label} ${e.hint} ${e.keywords}`),
      ...matching(this.ownEntries(), (e) => e.label).slice(0, MAX_OWN),
    ];
  });

  constructor() {
    // Focus the input each time the palette opens.
    this.shell.paletteOpen$.pipe(takeUntilDestroyed()).subscribe((isOpen) => {
      if (!isOpen) return;
      this.query.set('');
      this.activeIndex.set(0);
      afterNextRender(() => this.input()?.nativeElement.focus(), { injector: this.injector });
    });

    // Keep the entry chosen with the arrow keys in view.
    effect(() => {
      const index = this.activeIndex();
      if (!this.open()) return;
      afterNextRender(
        () => document.getElementById('pal-' + index)?.scrollIntoView({ block: 'nearest' }),
        { injector: this.injector },
      );
    });
  }

  onQuery(value: string): void {
    this.query.set(value);
    this.activeIndex.set(0);
    if (value.trim()) this.content.load();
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
    }
  }

  /**
   * The mouse picks an entry only when it moves: a list that appears or shrinks under a resting
   * pointer also sends mouse events, and must not change what Enter opens.
   */
  onPoint(event: MouseEvent, index: number): void {
    if (event.movementX || event.movementY) this.activeIndex.set(index);
  }

  select(entry: PaletteEntry): void {
    this.shell.closePalette();
    entry.run();
  }
}
