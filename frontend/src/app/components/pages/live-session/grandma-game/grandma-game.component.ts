import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  signal,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../../services/auth.service';
import { WorkoutExecutionService } from '../../../../services/workout-execution.service';
import { Ambience } from './audio/ambience';
import { GameAudio } from './audio/game-audio';
import { GameNarrator } from './engine/game-narrator';
import { GameSession, HudSnapshot } from './engine/game-session';
import { localQuoteMemory } from './engine/grandma-quotes';
import { localRecordStore } from './engine/ride-records';
import { openRide, readRideCheckpoint, rideCheckpoint } from './engine/ride-resume';
import { isHardEffort, type RideStage } from './engine/workout-stage';
import { loadPreferences } from './game-preferences';
import { GameSettings } from './game-settings';
import { RouteStart, sameStart } from './maps/world/world-starts';
import { HighlightRecorder, type RideHighlights } from './ride-highlights';
import { RideJournal } from './ride-journal';
import { every, HIDDEN_HZ, HUD_INTERVAL_S, RIDE_HZ, RideLoop } from './ride-loop';
import { RideCourse } from './ride-course';
import { RideMarkers } from './ride-markers';
import { RideNarration } from './ride-narration';
import type { RideOutcome } from './ride-progress';
import type { WonderId } from './engine/wonders';
import type { LoadingStep } from './ride3d/loading-steps';
import { RideScene } from './ride3d/ride-scene';
import { watchBattery } from './sketch/power-source';
import { rideReport } from './sketch/ride-report';
import { GameHudComponent } from './ui/game-hud/game-hud.component';
import { GameMenuComponent } from './ui/game-menu/game-menu.component';
import { JunctionCardComponent } from './ui/junction-card/junction-card.component';
import { MapModeComponent } from './ui/map-mode/map-mode.component';
import { RideCamera } from './ui/photo';
import { RideSideStackComponent } from './ui/side-stack/side-stack.component';
import { trackHeight } from './ui/track-height';

/**
 * "Ride with grandma": a ride through a painted world, driven by the home-trainer's
 * live power. Grandma stays beside you while you hold the workout target, rolls ahead and
 * waits when you fade, and lights her rockets to follow you when you overdo it.
 */
@Component({
  selector: 'app-grandma-game',
  standalone: true,
  imports: [
    TranslatePipe,
    GameHudComponent,
    GameMenuComponent,
    MapModeComponent,
    RideSideStackComponent,
    JunctionCardComponent,
  ],
  templateUrl: './grandma-game.component.html',
  styleUrl: './grandma-game.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.hidden]': '!active' },
})
export class GrandmaGameComponent implements OnInit, OnChanges, OnDestroy {
  @Input() targetPower = 0;
  @Input() currentPower = 0;
  @Input() cadence = 0;
  @Input() heartRate = 0;
  @Input() paused = false;
  @Input() blockIndex = 0;
  @Input() workoutStage: RideStage | null = null;
  /** A ride without a workout: only then does grandma attack (a workout sets its own pace). */
  @Input() freeRide = true;
  /** Where in the world the ride starts; changing it starts again from there. */
  @Input() start: RouteStart = loadPreferences().start;
  /** False while another view is shown: the ride goes on but nothing is drawn. */
  @Input() active = true;
  /** False before the workout has started: the world waits behind the start menu. */
  @Input() started = true;
  /** Road gradient under the rider, in % (0.5 steps), for SIM mode on the trainer. */
  @Output() gradeChange = new EventEmitter<number>();
  /** True once the world is drawn (or the 2D map when the browser cannot draw it). */
  @Output() readyChange = new EventEmitter<boolean>();
  /** How far the world is from ready while it is not, for the page's loading screen. */
  @Output() loadingChange = new EventEmitter<{ done: number; step: LoadingStep }>();
  /** The ride so far in a few numbers, refreshed every few seconds, for the end summary. */
  @Output() recapChange = new EventEmitter<RideOutcome>();
  /** The ride's line, its moments and the pictures taken at them, for the end summary. */
  @Output() highlightsChange = new EventEmitter<RideHighlights>();

  @ViewChild('stage') private stageRef?: ElementRef<HTMLDivElement>;

  /** The bottom dock's height as `--dock-h` on the host (see `trackHeight`). */
  @ViewChild('dock') private set dockRef(ref: ElementRef<HTMLElement> | undefined) {
    this.stopDockWatch();
    this.stopDockWatch = trackHeight(ref?.nativeElement, this.host.nativeElement, '--dock-h');
  }
  private stopDockWatch: () => void = () => undefined;
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  private readonly ngZone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly keeper = inject(WorkoutExecutionService).companion;

  private readonly audio = new GameAudio();
  private readonly ambience = new Ambience();
  // The scene reports changes of its own fields (loading, shown, quality) through this.
  readonly view = new RideScene(
    () =>
      this.ngZone.run(() => {
        this.cdr.markForCheck();
        this.emitReady();
      }),
    (level, pace) => this.settings.rememberTier(level, pace),
    (seconds) => this.ambience.gust(seconds),
    (wonder) => this.meet(wonder),
  );
  readonly settings: GameSettings = new GameSettings(this.view, this.audio, this.ambience, () =>
    this.buildScene(),
  );
  readonly phase = signal<'loading' | 'racing'>('loading');
  readonly hud = signal<HudSnapshot | null>(null);
  readonly markers = new RideMarkers();
  readonly narrator = new GameNarrator(Math.random, localQuoteMemory());
  readonly camera = new RideCamera(() => this.view.capture());
  private readonly highlights = new HighlightRecorder(
    () => this.view.capture(),
    (highlights) => this.ngZone.run(() => this.highlightsChange.emit(highlights)),
  );

  /** A hard block of the workout is ridden: the overlay steps aside (see `prefs.focus`). */
  get focused(): boolean {
    return this.settings.prefs.focus && !this.paused && isHardEffort(this.workoutStage);
  }

  private session?: GameSession;
  private readonly records = localRecordStore();
  private readonly lang = () => this.translate.getCurrentLang() || 'en';
  private readonly narration = new RideNarration(this.narrator, this.audio, this.lang, (key) =>
    this.say(key),
  );
  private readonly journal = new RideJournal(this.narration, (outcome, outfits) =>
    this.ngZone.run(() => {
      if (outfits) this.view.setOutfits(outfits);
      this.recapChange.emit(outcome);
    }),
  );
  private readonly hudDue = every(HUD_INTERVAL_S);
  private destroyed = false;
  /** The stretch of road being drawn. */
  private readonly course = new RideCourse(() => ({
    start: this.say('GRANDMA_GAME.ARCH_START').toLocaleUpperCase(this.lang()),
    lang: this.lang(),
  }));
  private ready = false;
  private readonly loop = new RideLoop(
    () => (this.active ? RIDE_HZ : HIDDEN_HZ),
    (elapsed) => this.advance(elapsed),
  );
  private readonly stopBatteryWatch = watchBattery((on) => (this.settings.onBattery = on));
  private readonly say = (key: string) => this.translate.instant(key) as string;

  /** The rider's threshold power, W (0: unknown): a sprint is told from it. */
  private get ftp(): number {
    return this.auth.currentUser?.ftp ?? 0;
  }

  ngOnInit(): void {
    void this.startRide(this.start, this.keeper.take());
  }

  ngOnChanges(changes: SimpleChanges): void {
    const block = changes['blockIndex'];
    if (block && !block.firstChange && this.session)
      this.narration.blockStarted(this.workoutStage, this.session.race.rideSeconds);
    if (changes['active']?.previousValue === false) this.loop.now(this.ngZone);
    const start = changes['start'];
    if (start && !start.firstChange && !sameStart(start.currentValue, start.previousValue))
      void this.startRide(start.currentValue);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopDockWatch();
    this.stopRide();
    this.view.dispose();
    this.audio.dispose();
    this.ambience.dispose();
    this.stopBatteryWatch();
    if (this.ready) this.readyChange.emit(false);
  }

  /** Emitted on change only; `phase` and `view.loading` together say the ride is ready. */
  private emitReady(): void {
    if (this.view.loading !== null && !this.destroyed)
      this.loadingChange.emit({ done: this.view.loading, step: this.view.step });
    const ready = !this.destroyed && this.phase() === 'racing' && this.view.loading === null;
    if (ready === this.ready) return;
    this.ready = ready;
    this.readyChange.emit(ready);
  }

  /** `kept`: what the workout's checkpoint kept of the ride to come back to after a reload. */
  async startRide(start: RouteStart, kept?: unknown): Promise<void> {
    this.stopRide();
    const saved = readRideCheckpoint(kept);
    if (!saved) this.settings.startRide(start);
    this.phase.set('loading');
    this.emitReady();
    // Let the loading screen paint before the (synchronous) world build.
    await new Promise((resolve) => setTimeout(resolve, 30));
    if (this.destroyed) return;
    this.audio.prepare();
    this.ambience.prepare();
    const mass = this.auth.currentUser?.weightKg;
    const { session, career } = openRide(saved, start, mass, this.records);
    // The checkpoint was of no use after all: this is a new ride like any other.
    if (saved && !career) this.settings.startRide(start);
    this.session = session;
    this.highlights.reset();
    this.journal.progress.startRide(this.settings.ambiance, career);
    this.keeper.keep(() => rideCheckpoint(session, this.journal.progress));
    this.markers.start(session);
    this.narration.welcome(this.journal.progress.openChallenge, this.settings.ambiance, session);
    this.phase.set('racing');
    // Synchronous render: buildScene needs the #stage element of the racing view.
    this.cdr.detectChanges();
    this.buildScene();
    this.refreshHud();
    // Without a picture the scene never reports: the 2D map is ready right away.
    this.emitReady();
    this.ngZone.runOutsideAngular(() => this.loop.start());
  }

  /** Saves the view on screen as a picture, captioned with the route and the ride so far. */
  async takePhoto(): Promise<void> {
    const session = this.session;
    if (!session) return;
    if (!(await this.camera.snap(session, this.say, this.lang())) || this.destroyed) return;
    this.audio.bell();
    this.narrator.notice('camera', 'GRANDMA_GAME.TOAST_PHOTO', session.race.rideSeconds);
  }

  retryScene(): void {
    this.view.retry();
    this.buildScene();
  }

  private buildScene(): void {
    const stage = this.stageRef?.nativeElement;
    const session = this.session;
    if (!stage || !session || this.phase() !== 'racing') return;
    const course = this.course.start(session);
    const options = this.settings.sceneOptions(this.journal.progress.outfits);
    this.ngZone.runOutsideAngular(() => this.view.start(stage, course, options));
  }

  /** Picks the road at the junction ahead (index among its roads, left to right). */
  chooseRoad(index: number): void {
    const session = this.session;
    if (!session) return;
    session.choose(index);
    this.slideCourse(session);
    this.refreshHud();
  }

  /** A wonder came in sight: noted in the rider's book, with a word from grandma. */
  private meet(wonder: WonderId): void {
    const session = this.session;
    if (!session || !this.started) return;
    const first = this.journal.progress.meet(wonder);
    this.narration.wonder(wonder, first, session.race.rideSeconds);
  }

  /** Hands the picture the next stretch of road when there is one (see `RideCourse`). */
  private slideCourse(session: GameSession): void {
    const next = this.course.next(session);
    if (next) this.view.setCourse(next);
  }

  private stopRide(): void {
    this.loop.stop();
    this.view.teardown();
    // The ride becomes the ghost of the next ones when it beats the current ghost.
    this.session?.finish();
    if (this.session) this.journal.record(this.session);
    this.keeper.keep(null);
    this.session = undefined;
  }

  private advance(elapsed: number): void {
    const session = this.session;
    if (!session) return;
    const tick = session.advance(elapsed, {
      powerW: this.currentPower,
      targetW: this.targetPower,
      paused: this.paused,
      attacks: this.freeRide,
    });
    // Before the start nothing is on screen yet: her welcome waits for the rider.
    const pausedS = this.paused && this.started ? elapsed : 0;
    this.narration.react(tick, session, this.cadence, pausedS, this.workoutStage);
    this.journal.tick(elapsed, session);
    this.highlights.update(
      tick.race.riderDist,
      (d) => session.track.sample(d),
      tick.play,
      tick.race.rideSeconds,
      this.active && this.started && this.view.shown,
    );
    const grade = this.course.gradeChange(session);
    if (grade !== null) this.ngZone.run(() => this.gradeChange.emit(grade));
    if (this.active) this.slideCourse(session);
    // Drawn on every screen refresh from this report; nothing is drawn while hidden.
    this.view.update({ visible: this.active, maxFps: this.settings.maxFps(this.paused) });
    if (this.active)
      this.view.report(
        rideReport(tick, {
          lapDistance: tick.race.riderDist,
          cadence: this.cadence,
          effort: this.targetPower > 0 ? this.currentPower / this.targetPower : 0,
          intensity: this.ftp > 0 ? this.currentPower / this.ftp : 0,
          paused: this.paused || !this.started,
          speech: this.narration.spoken(this.say),
          banner: this.narration.banner(this.workoutStage, tick.race, this.say),
        }),
      );
    if (this.hudDue(elapsed)) {
      this.refreshHud();
      this.ambience.update({
        region: session.region,
        ambiance: this.settings.ambiance,
        speed: tick.race.riderSpeed,
        pedalling: this.cadence > 0 || this.currentPower > 0,
        playing: this.active && this.started && !this.paused && this.view.shown,
      });
    }
  }

  private refreshHud(): void {
    const session = this.session;
    if (!session || this.destroyed) return;
    const hud = session.snapshot();
    this.hud.set(hud);
    this.markers.refresh(session, hud);
  }
}
