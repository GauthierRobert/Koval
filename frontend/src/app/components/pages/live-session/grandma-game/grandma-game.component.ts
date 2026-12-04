import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  NgZone,
  OnDestroy,
  Output,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import {
  GRANDMA_QUOTES,
  GrandmaMood,
  initialRaceState,
  MAX_OVERTAKES,
  RaceState,
  stepRace,
} from './grandma-race';
import type { GrandmaScene } from './grandma-scene';

const QUOTE_INTERVAL_S = 4;
const CRUISE_SPEED_MS = 9;

@Component({
  selector: 'app-grandma-game',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './grandma-game.component.html',
  styleUrl: './grandma-game.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GrandmaGameComponent implements AfterViewInit, OnDestroy {
  @Input() targetPower = 200;
  @Input() currentPower = 0;
  @Output() gameEnded = new EventEmitter<void>();

  @ViewChild('stage', { static: true }) private stageRef!: ElementRef<HTMLDivElement>;

  private readonly ngZone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly overtakeSlots = Array.from({ length: MAX_OVERTAKES }, (_, i) => i);
  race: RaceState = initialRaceState();
  quoteKey = GRANDMA_QUOTES.cruising[0];
  bubble: { x: number; y: number } | null = null;
  webglFailed = false;

  private scene?: GrandmaScene;
  private resizeObserver?: ResizeObserver;
  private animationId?: number;
  private lastFrame = 0;
  private quoteTimer = 0;
  private quoteIndex = 0;
  private lastMood: GrandmaMood = 'cruising';
  private audio?: AudioContext;
  private destroyed = false;

  async ngAfterViewInit(): Promise<void> {
    try {
      // Lazy-load Three.js so it only ships when someone opens the game.
      const { GrandmaScene } = await import('./grandma-scene');
      if (this.destroyed) return;
      this.scene = new GrandmaScene(this.stageRef.nativeElement);
    } catch {
      this.webglFailed = true;
      this.cdr.markForCheck();
      return;
    }
    this.observeSize();
    // requestAnimationFrame outside the zone: no global change detection 60×/sec.
    this.ngZone.runOutsideAngular(() => {
      this.lastFrame = performance.now();
      this.animationId = requestAnimationFrame(this.loop);
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.resizeObserver?.disconnect();
    this.scene?.dispose();
    void this.audio?.close();
  }

  get minutesInZone(): string {
    const s = Math.floor(this.race.inZoneSeconds);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  rematch(): void {
    this.race = initialRaceState();
    this.pickQuote(this.race.mood, true);
  }

  closeGame(): void {
    this.gameEnded.emit();
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    this.race = stepRace(this.race, dt, this.currentPower, this.targetPower);
    if (this.race.justOvertook) this.ringBell();
    this.updateQuote(dt);

    const ratio = this.targetPower > 0 ? this.currentPower / this.targetPower : 1;
    this.scene?.render(dt, {
      gap: this.race.gap,
      speed: CRUISE_SPEED_MS * Math.min(1.6, Math.max(0.3, ratio)),
      mood: this.race.mood,
    });
    this.bubble = this.scene?.grandmaHeadOnScreen() ?? null;

    this.cdr.detectChanges();
    this.animationId = requestAnimationFrame(this.loop);
  };

  private observeSize(): void {
    const host = this.stageRef.nativeElement;
    this.resizeObserver = new ResizeObserver(() =>
      this.scene?.resize(host.clientWidth, host.clientHeight),
    );
    this.resizeObserver.observe(host);
    this.scene?.resize(host.clientWidth, host.clientHeight);
  }

  private updateQuote(dt: number): void {
    this.quoteTimer += dt;
    const moodChanged = this.race.mood !== this.lastMood;
    if (moodChanged || this.quoteTimer >= QUOTE_INTERVAL_S) {
      this.pickQuote(this.race.mood, moodChanged);
    }
  }

  private pickQuote(mood: GrandmaMood, reset: boolean): void {
    const quotes = GRANDMA_QUOTES[mood];
    this.quoteIndex = reset ? 0 : (this.quoteIndex + 1) % quotes.length;
    this.quoteKey = quotes[this.quoteIndex];
    this.lastMood = mood;
    this.quoteTimer = 0;
  }

  /** Two-tone "dring dring" bicycle bell, synthesised with Web Audio. */
  private ringBell(): void {
    try {
      this.audio ??= new AudioContext();
      const ctx = this.audio;
      [0, 0.18].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = 1760;
        const t = ctx.currentTime + offset;
        gain.gain.setValueAtTime(0.25, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    } catch {
      // Audio is a bonus; ignore browsers that block it.
    }
  }
}
