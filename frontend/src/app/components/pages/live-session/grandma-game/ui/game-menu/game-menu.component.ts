import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  Output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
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
 * Shortcuts: M sound, F full screen, H overlay, P photo.
 */
@Component({
  selector: 'app-game-menu',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './game-menu.component.html',
  styleUrl: './game-menu.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameMenuComponent {
  @Input() muted = false;
  @Input() quality: QualityPreference = 'auto';
  @Input() activeQuality: QualityLevel | null = null;
  @Input() frameRate: FrameRatePreference = 'auto';
  @Input() ambiance: AmbiancePreference = 'auto';
  @Input() hud: HudMode = 'full';
  @Input() showScene = true;
  /** False while the game is hidden or not started: its keys must not act behind the scenes. */
  @Input() shortcuts = true;
  @Output() toggleSound = new EventEmitter<void>();
  @Output() qualityChange = new EventEmitter<QualityPreference>();
  @Output() frameRateChange = new EventEmitter<FrameRatePreference>();
  @Output() ambianceChange = new EventEmitter<AmbiancePreference>();
  @Output() hudChange = new EventEmitter<HudMode>();
  @Output() photo = new EventEmitter<void>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  readonly qualities: QualityPreference[] = ['auto', 'low', 'medium', 'high'];
  readonly frameRates = FRAME_RATES;
  readonly ambiances = AMBIANCE_PREFERENCES;
  readonly hudModes = HUD_MODES;
  readonly settingsOpen = signal(false);
  readonly fullscreen = signal(!!document.fullscreenElement);
  /** iPhone Safari has no Fullscreen API for pages: no button that does nothing. */
  readonly canFullscreen =
    !!document.fullscreenEnabled &&
    typeof document.documentElement.requestFullscreen === 'function';

  /** From the settings card (phones): close it first so the photo shows the road. */
  takePhoto(): void {
    this.settingsOpen.set(false);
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
    this.settingsOpen.update((open) => !open);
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

  onHud(event: Event): void {
    this.hudChange.emit((event.target as HTMLSelectElement).value as HudMode);
  }

  @HostListener('document:pointerdown', ['$event'])
  onOutsidePointer(event: Event): void {
    if (this.settingsOpen() && !this.host.nativeElement.contains(event.target as Node))
      this.settingsOpen.set(false);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.settingsOpen()) {
      this.settingsOpen.set(false);
      return;
    }
    if (
      !this.shortcuts ||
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
        this.hudChange.emit(this.hud === 'full' ? 'minimal' : 'full');
        break;
      case 'p':
        if (this.showScene) this.photo.emit();
        break;
    }
  }
}

/** Keys typed in a field (or a select being browsed) are not shortcuts. */
function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return !!target?.closest?.('input, textarea, select, [contenteditable="true"]');
}
