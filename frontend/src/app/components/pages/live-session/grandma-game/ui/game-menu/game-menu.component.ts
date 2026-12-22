import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Injector,
  Input,
  Output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CloseOnEscapeDirective } from '../../../../../shared/close-on-escape/close-on-escape.directive';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { ModalStackService } from '../../../../../shared/modal-shell/modal-stack.service';
import { SOUNDSCAPES, type Soundscape } from '../../audio/ambience';
import { HUD_MODES, type HudMode } from '../../game-preferences';
import { AMBIANCE_PREFERENCES, type AmbiancePreference } from '../../maps/ambiance';
import {
  FRAME_RATES,
  type FrameRatePreference,
  type QualityLevel,
  type QualityPreference,
} from '../../sketch/sketch-quality';

/**
 * Game toolbar: settings (graphics, frame rate, ambiance), sound, browser full
 * screen, then whatever the host projects (the ride actions: data view, end ride).
 * Shortcuts: M sound, F full screen, H overlay, P photo; none of them under a dialog.
 */
@Component({
  selector: 'app-game-menu',
  standalone: true,
  imports: [TranslatePipe, IconComponent, CloseOnEscapeDirective],
  templateUrl: './game-menu.component.html',
  styleUrl: './game-menu.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameMenuComponent {
  @Input() muted = false;
  @Input() soundscape: Soundscape = 'all';
  @Input() quality: QualityPreference = 'auto';
  @Input() activeQuality: QualityLevel | null = null;
  @Input() frameRate: FrameRatePreference = 'auto';
  @Input() ambiance: AmbiancePreference = 'auto';
  @Input() hud: HudMode = 'full';
  /** The overlay steps aside during the hard blocks of a workout. */
  @Input() focus = true;
  @Input() showScene = true;
  /**
   * False while the game is hidden or not started: its keys must not act behind the scenes,
   * and its settings card must not stay open there (an open card mutes the ride's shortcuts).
   */
  @Input() set shortcuts(on: boolean) {
    this.keys = on;
    if (!on) this.settingsOpen.set(false);
  }
  private keys = true;
  @Output() toggleSound = new EventEmitter<void>();
  @Output() soundscapeChange = new EventEmitter<Soundscape>();
  @Output() qualityChange = new EventEmitter<QualityPreference>();
  @Output() frameRateChange = new EventEmitter<FrameRatePreference>();
  @Output() ambianceChange = new EventEmitter<AmbiancePreference>();
  @Output() hudChange = new EventEmitter<HudMode>();
  @Output() focusChange = new EventEmitter<boolean>();
  @Output() photo = new EventEmitter<void>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);
  private readonly modals = inject(ModalStackService);
  private readonly settingsButton = viewChild<ElementRef<HTMLElement>>('settingsButton');
  private readonly settingsCard = viewChild<ElementRef<HTMLElement>>('settingsCard');

  readonly qualities: QualityPreference[] = ['auto', 'low', 'medium', 'high', 'ultra'];
  readonly frameRates = FRAME_RATES;
  readonly ambiances = AMBIANCE_PREFERENCES;
  readonly hudModes = HUD_MODES;
  readonly soundscapes = SOUNDSCAPES;
  readonly settingsOpen = signal(false);
  readonly fullscreen = signal(!!document.fullscreenElement);
  /** iPhone Safari has no Fullscreen API for pages: no button that does nothing. */
  readonly canFullscreen =
    !!document.fullscreenEnabled &&
    typeof document.documentElement.requestFullscreen === 'function';

  /** From the settings card (phones): close it first so the photo shows the road. */
  takePhoto(): void {
    this.closeSettings();
    this.photo.emit();
  }

  /** Browser full screen on top of the in-page one (hides the browser chrome too). */
  toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.fullscreen.set(!!document.fullscreenElement);
  }

  toggleSettings(): void {
    if (this.settingsOpen()) this.closeSettings();
    else this.openSettings();
  }

  /** The card sits after the whole toolbar: the focus goes to its first setting. */
  private openSettings(): void {
    this.settingsOpen.set(true);
    afterNextRender(
      () => this.settingsCard()?.nativeElement.querySelector<HTMLElement>('select')?.focus(),
      { injector: this.injector },
    );
  }

  /** Closes the card; the focus it held goes back to the button that opened it. */
  closeSettings(): void {
    if (!this.settingsOpen()) return;
    const held = this.settingsCard()?.nativeElement.contains(document.activeElement);
    this.settingsOpen.set(false);
    if (held) this.settingsButton()?.nativeElement.focus();
  }

  onQuality(event: Event): void {
    this.qualityChange.emit((event.target as HTMLSelectElement).value as QualityPreference);
  }

  onFrameRate(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.frameRateChange.emit(value === 'auto' ? 'auto' : (Number(value) as 30 | 60));
  }

  onAmbiance(event: Event): void {
    this.ambianceChange.emit((event.target as HTMLSelectElement).value as AmbiancePreference);
  }

  onSoundscape(event: Event): void {
    this.soundscapeChange.emit((event.target as HTMLSelectElement).value as Soundscape);
  }

  onHud(event: Event): void {
    this.hudChange.emit((event.target as HTMLSelectElement).value as HudMode);
  }

  onFocus(event: Event): void {
    this.focusChange.emit((event.target as HTMLSelectElement).value === 'focus');
  }

  @HostListener('document:pointerdown', ['$event'])
  onOutsidePointer(event: Event): void {
    if (this.settingsOpen() && !this.host.nativeElement.contains(event.target as Node))
      this.closeSettings();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (
      !this.keys ||
      // The settings card is a layer of its own, and it lists these shortcuts: they work in it.
      this.modals.openCount > (this.settingsOpen() ? 1 : 0) ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.repeat ||
      isTyping(event)
    )
      return;
    switch (event.key.toLowerCase()) {
      case 'm':
        this.toggleSound.emit();
        break;
      case 'f':
        this.toggleFullscreen();
        break;
      case 'h':
        this.hudChange.emit(HUD_MODES[(HUD_MODES.indexOf(this.hud) + 1) % HUD_MODES.length]);
        break;
      case 'p':
        if (this.showScene) this.takePhoto();
        break;
    }
  }
}

/**
 * Keys typed in a field are not shortcuts. A select only takes a letter that starts one of
 * its choices (it jumps to it): any other letter stays a shortcut, so that H still changes
 * the display right after the display was picked from its list.
 */
function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  const field = target?.closest?.('input, textarea, select, [contenteditable="true"]');
  if (!field) return false;
  if (!(field instanceof HTMLSelectElement)) return true;
  const key = event.key.toLowerCase();
  return Array.from(field.options).some((o) => o.text.trim().toLowerCase().startsWith(key));
}
