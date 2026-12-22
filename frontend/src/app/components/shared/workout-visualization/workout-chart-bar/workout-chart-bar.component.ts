import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  inject,
  Input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { WorkoutBlock, flattenElements, Training } from '../../../../models/training.model';
import { AuthService } from '../../../../services/auth.service';
import { DurationEstimationService } from '../../../../services/duration-estimation.service';
import { ResponsiveService } from '../../../../services/responsive.service';
import { ZoneSystem } from '../../../../services/zone';
import { intensityValueFromUser } from '../workout-visualization.utils';
import { getBlockColor as sharedGetBlockColor, withRamps } from '../../block-helpers/block-helpers';
import { SwimMetaChipsComponent } from '../../swim-meta/swim-meta-chips.component';
import { SetMarkComponent } from '../set-mark/set-mark.component';
import { SetMark, computeSetMarks } from '../set-brackets.util';
import { SportType } from '../../../../services/zone';
import { pauseBarIntensities } from '../workout-visualization.utils';

@Component({
  selector: 'app-workout-chart-bar',
  standalone: true,
  imports: [CommonModule, TranslatePipe, SwimMetaChipsComponent, SetMarkComponent],
  templateUrl: './workout-chart-bar.component.html',
  styleUrl: './workout-chart-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutChartBarComponent implements AfterViewInit, OnDestroy {
  @Input({ transform: withRamps }) blocks: WorkoutBlock[] = [];
  @Input() displayUnit: 'PERCENT' | 'ABSOLUTE' = 'PERCENT';
  @Input() ftp = 0;
  @Input() sportType = '';
  @Input() compact = false;
  @Input() training: Training | null = null;
  @Input() currentZoneSystem: ZoneSystem | null = null;

  @ViewChild('chartArea') chartAreaRef?: ElementRef<HTMLDivElement>;

  private authService = inject(AuthService);
  private durationService = inject(DurationEstimationService);
  private translate = inject(TranslateService);
  private responsive = inject(ResponsiveService);
  private zone = inject(NgZone);

  /** Block index currently under a touch-scrub finger (null when not scrubbing). Drives .active class → tooltip. */
  readonly activeIndex = signal<number | null>(null);
  readonly isMobile = toSignal(this.responsive.isMobile$, { initialValue: false });

  private touchStartX = 0;
  private touchStartY = 0;
  private touchGesture: 'undecided' | 'scrub' | 'scroll' = 'undecided';
  private readonly touchMoveListener = (e: TouchEvent) => this.handleTouchMove(e);

  ngAfterViewInit(): void {
    const el = this.chartAreaRef?.nativeElement;
    if (!el) return;
    // Native listener (passive: false) so scrubbing can preventDefault to block page scroll.
    this.zone.runOutsideAngular(() => {
      el.addEventListener('touchmove', this.touchMoveListener, { passive: false });
    });
  }

  ngOnDestroy(): void {
    this.chartAreaRef?.nativeElement.removeEventListener('touchmove', this.touchMoveListener);
  }

  onTouchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!touch) return;
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
    this.touchGesture = 'undecided';
    this.updateActiveAt(touch.clientX);
  }

  onTouchEnd(): void {
    this.touchGesture = 'undecided';
    this.activeIndex.set(null);
  }

  private handleTouchMove(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!touch) return;

    if (this.touchGesture === 'undecided') {
      const dx = Math.abs(touch.clientX - this.touchStartX);
      const dy = Math.abs(touch.clientY - this.touchStartY);
      if (dx >= 4 || dy >= 4) {
        if (dx >= dy) {
          this.touchGesture = 'scrub';
        } else {
          this.touchGesture = 'scroll';
          this.activeIndex.set(null);
          return;
        }
      }
    }

    this.updateActiveAt(touch.clientX);

    if (this.touchGesture === 'scrub' && event.cancelable) {
      event.preventDefault();
    }
  }

  private updateActiveAt(clientX: number): void {
    const el = this.chartAreaRef?.nativeElement;
    if (!el) return;
    // Walk real DOM wrappers so the hit-test accounts for the 2px gap between bars.
    const wrappers = el.querySelectorAll<HTMLElement>('.block-bar-wrapper');
    if (wrappers.length === 0) return;
    for (let i = 0; i < wrappers.length; i++) {
      const r = wrappers[i].getBoundingClientRect();
      if (clientX >= r.left - 1 && clientX <= r.right + 1) {
        this.activeIndex.set(i);
        return;
      }
    }
    const firstLeft = wrappers[0].getBoundingClientRect().left;
    this.activeIndex.set(clientX < firstLeft ? 0 : wrappers.length - 1);
  }

  get displayFlatBlocks(): WorkoutBlock[] {
    return flattenElements(this.blocks);
  }

  private setMarksFor: WorkoutBlock[] | null = null;
  private setMarksCache: (SetMark | null)[] = [];

  /** Set bracket marker per bar (aligned with displayFlatBlocks), recomputed only when blocks change. */
  get setMarks(): (SetMark | null)[] {
    if (this.setMarksFor !== this.blocks) {
      this.setMarksFor = this.blocks;
      this.setMarksCache = computeSetMarks(
        this.blocks,
        (this.sportType || 'CYCLING') as SportType,
        {
          free: this.translate.instant('WORKOUT_VIZ.INTENSITY_FREE').toLowerCase(),
          rest: this.translate.instant('WORKOUT_VIZ.SET_REST'),
        },
        (leaf) => this.getEstimatedBlockDuration(leaf),
      );
    }
    return this.setMarksCache;
  }

  getBlockWidth(block: WorkoutBlock): number {
    if (!this.training) return 0;
    if (this.sportType === 'SWIMMING') return this.swimBlockWidth(block);
    const totalDuration = this.getNumericalTotalDuration();
    if (totalDuration === 0) return 0;
    return (this.getEstimatedBlockDuration(block) / totalDuration) * 100;
  }

  private pauseIntensitiesFor: WorkoutBlock[] | null = null;
  private pauseIntensitiesCache: (number | null)[] = [];

  /** Group mean intensity per PAUSE bar (aligned with displayFlatBlocks), recomputed only when blocks change. */
  private get pauseIntensities(): (number | null)[] {
    if (this.pauseIntensitiesFor !== this.blocks) {
      this.pauseIntensitiesFor = this.blocks;
      this.pauseIntensitiesCache = pauseBarIntensities(this.blocks);
    }
    return this.pauseIntensitiesCache;
  }

  /** Swims are written in metres: bars are sized by distance and pool rest is a thin gap. */
  private swimBlockWidth(block: WorkoutBlock): number {
    const blocks = this.displayFlatBlocks;
    const restCount = blocks.filter((b) => this.isPoolRest(b)).length;
    const meters = blocks
      .filter((b) => !this.isPoolRest(b))
      .reduce((acc, b) => acc + this.estimatedMeters(b), 0);
    if (meters === 0) return 0;
    const restShare = Math.min(0.15, restCount * 0.006);
    if (this.isPoolRest(block)) return (restShare * 100) / Math.max(restCount, 1);
    return (this.estimatedMeters(block) / meters) * (1 - restShare) * 100;
  }

  private isPoolRest(block: WorkoutBlock): boolean {
    return block.type === 'PAUSE' || (!block.distanceMeters && block.label === 'Active Rest');
  }

  private estimatedMeters(block: WorkoutBlock): number {
    if (!this.training) return 0;
    return this.durationService.estimateDistance(block, this.training, this.currentZoneSystem);
  }

  getBlockHeight(block: WorkoutBlock, index?: number): number {
    const maxI = this.getMaxIntensity();
    if (block.type === 'PAUSE') {
      const groupIntensity = index !== undefined ? this.pauseIntensities[index] : null;
      return groupIntensity ? (groupIntensity / maxI) * 100 : 100;
    }
    if (block.type === 'FREE') return (65 / maxI) * 100;
    if (block.type === 'TRANSITION') return (30 / maxI) * 100;

    const target = this.getEffectiveIntensity(block, 'TARGET');
    const start = this.getEffectiveIntensity(block, 'START');
    const end = this.getEffectiveIntensity(block, 'END');

    const intensity = block.type === 'RAMP' ? Math.max(start, end) : target;
    return (intensity / maxI) * 100;
  }

  getBlockColor(block: WorkoutBlock): string {
    return sharedGetBlockColor(block, this.sportType);
  }

  getBlockClipPath(block: WorkoutBlock): string {
    if (block.type !== 'RAMP') return 'none';

    const maxI = this.getMaxIntensity();
    const startVal = this.getEffectiveIntensity(block, 'START');
    const endVal = this.getEffectiveIntensity(block, 'END');

    const startH = (startVal / maxI) * 100;
    const endH = (endVal / maxI) * 100;
    const currentH = Math.max(startH, endH);

    if (currentH === 0) return 'none';

    const startRel = 100 - (startH / currentH) * 100;
    const endRel = 100 - (endH / currentH) * 100;

    return `polygon(0% ${startRel}%, 100% ${endRel}%, 100% 100%, 0% 100%)`;
  }

  getEffectiveIntensity(block: WorkoutBlock, type: 'TARGET' | 'START' | 'END' = 'TARGET'): number {
    let percent: number | undefined;
    if (type === 'TARGET') percent = block.intensityTarget;
    else if (type === 'START') percent = block.intensityStart;
    else if (type === 'END') percent = block.intensityEnd;

    if (percent !== undefined && percent !== null) return percent;
    return 0;
  }

  getMaxIntensity(): number {
    if (!this.training) return 150;

    const intensities = this.displayFlatBlocks.flatMap((b) => [
      this.getEffectiveIntensity(b, 'TARGET'),
      this.getEffectiveIntensity(b, 'START'),
      this.getEffectiveIntensity(b, 'END'),
    ]);

    const maxBlockIntensity = intensities.length > 0 ? Math.max(...intensities) : 0;
    // Extra headroom when set brackets are drawn so they never sit on top of the bars.
    const headroom = this.setMarks.some((m) => m !== null) ? 40 : 20;
    return Math.max(150, maxBlockIntensity + headroom);
  }

  getYAxisLabels(): number[] {
    const maxI = this.getMaxIntensity();
    const step = maxI > 200 ? 100 : 50;
    const labels = [];
    for (let i = 0; i <= maxI; i += step) {
      labels.unshift(i);
    }
    return labels;
  }

  /** Vertical position (% from the bottom) of an intensity on the same scale as the bars. */
  getYPosition(intensity: number): number {
    return (intensity / this.getMaxIntensity()) * 100;
  }

  getNumericalTotalDuration(): number {
    if (!this.training) return 0;
    if (this.training.estimatedDurationSeconds) return this.training.estimatedDurationSeconds;
    return this.displayFlatBlocks.reduce((acc, b) => acc + this.getEstimatedBlockDuration(b), 0);
  }

  getEstimatedBlockDuration(block: WorkoutBlock): number {
    if (!this.training) return 0;
    return this.durationService.estimateDuration(block, this.training, this.currentZoneSystem);
  }

  getDisplayIntensity(block: WorkoutBlock): string {
    if (block.type === 'PAUSE')
      return this.translate.instant('WORKOUT_VIZ.INTENSITY_PAUSE').toUpperCase();
    if (block.type === 'FREE')
      return this.translate.instant('WORKOUT_VIZ.INTENSITY_FREE').toUpperCase();
    if (block.type === 'TRANSITION') return block.transitionType ?? 'T';

    const start = this.getEffectiveIntensity(block, 'START');
    const end = this.getEffectiveIntensity(block, 'END');
    const target = this.getEffectiveIntensity(block, 'TARGET');

    if (this.displayUnit === 'ABSOLUTE') {
      if (block.type === 'RAMP') {
        const from = this.calculateIntensityValue(start).split(' ')[0];
        return `${from}–${this.calculateIntensityValue(end)}`;
      }
      return this.calculateIntensityValue(target);
    }

    if (block.type === 'RAMP') return `${Math.round(start)}–${Math.round(end)}%`;
    return `${Math.round(target)}%`;
  }

  isNarrowBlock(block: WorkoutBlock): boolean {
    // Mobile viewports get a stricter threshold: narrower blocks are unreadable in
    // absolute pixels, so a 5–9% bar on a 400px chart can't fit a horizontal label.
    // A ramp's label holds two values: it needs about twice the room.
    const ramp = block.type === 'RAMP' ? 2 : 1;
    const threshold = (this.isMobile() ? 9 : 5) * ramp;
    return block.type === 'PAUSE' || this.getBlockWidth(block) < threshold;
  }

  calculateIntensityValue(percent: number | undefined): string {
    if (!this.training) return '-';
    return intensityValueFromUser(percent, this.training, this.authService.currentUser);
  }

  formatBlockDurationOrDistance(block: WorkoutBlock): string {
    if (!block.durationSeconds && block.distanceMeters) {
      const km = block.distanceMeters / 1000;
      return km >= 1 ? `${km}km` : `${block.distanceMeters}m`;
    }
    return this.formatDuration(block.durationSeconds, block);
  }

  formatDuration(seconds: number | undefined, block?: WorkoutBlock): string {
    if (seconds === undefined && block) {
      seconds = this.getEstimatedBlockDuration(block);
    }
    if (seconds === undefined) return '0min';

    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    if (s === 0) return `${m}min`;
    if (m === 0) return `${s}sec`;
    return `${m}m ${s}sec`;
  }
}
