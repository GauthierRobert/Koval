import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  OnChanges,
  ViewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { ScheduledWorkout } from '../../../services/coach.service';
import { uiLocale } from '../../../utils/locale.util';

interface DayInfo {
  date: Date;
  key: string;
  isToday: boolean;
}

// Canonical sport→theme-variable mapping, kept in sync with SportIconComponent.
const SPORT_COLOR_VARS: Record<string, string> = {
  CYCLING: '--success-color',
  RUNNING: '--danger-color',
  SWIMMING: '--secondary-color',
  BRICK: '--accent-color',
  GYM: '--text-muted',
};

function getSportColor(styles: CSSStyleDeclaration, sport?: string): string {
  const cssVar = SPORT_COLOR_VARS[sport || ''] || SPORT_COLOR_VARS['CYCLING'];
  return styles.getPropertyValue(cssVar).trim() || '#FF9D00';
}

@Component({
  selector: 'app-training-load-chart',
  standalone: true,
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="load-chart-wrap">
      <span class="load-chart-label">{{ 'CALENDAR.WEEKLY_LOAD' | translate }}</span>
      <canvas #canvas class="load-canvas"></canvas>
    </div>
  `,
  styles: [
    `
      .load-chart-wrap {
        padding: 0 0 4px;
      }
      .load-chart-label {
        font-size: 10px;
        letter-spacing: 0.12em;
        color: var(--text-muted, #666);
        text-transform: uppercase;
        display: block;
        margin-bottom: 6px;
      }
      .load-canvas {
        width: 100%;
        height: 72px;
        display: block;
      }
    `,
  ],
})
export class TrainingLoadChartComponent implements OnChanges, AfterViewInit {
  @Input() workoutsByDay: Map<string, ScheduledWorkout[]> = new Map();
  @Input() days: DayInfo[] = [];

  @ViewChild('canvas') private canvasRef!: ElementRef<HTMLCanvasElement>;

  private ready = false;

  ngAfterViewInit(): void {
    this.ready = true;
    this.draw();
  }

  ngOnChanges(): void {
    if (this.ready) this.draw();
  }

  private draw(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas || this.days.length === 0) return;

    const W = (canvas.width = canvas.offsetWidth || 560);
    const H = (canvas.height = canvas.offsetHeight || 72);

    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);

    const styles = getComputedStyle(canvas);

    const marginB = 20;
    const chartH = H - marginB - 4;
    const barSlot = W / 7;

    // Build per-day, per-sport load data
    interface SportLoad {
      sport: string;
      color: string;
      load: number;
    }

    const dailyData = this.days.map((day) => {
      const workouts = this.workoutsByDay.get(day.key) || [];
      const sportMap = new Map<string, { completed: number; pending: number }>();

      for (const w of workouts) {
        const sport = w.sportType || 'CYCLING';
        const entry = sportMap.get(sport) || { completed: 0, pending: 0 };
        const load = w.tss || (w.totalDurationSeconds ? w.totalDurationSeconds / 60 : 0);
        if (w.status === 'COMPLETED') {
          entry.completed += load;
        } else {
          entry.pending += load;
        }
        sportMap.set(sport, entry);
      }

      const totalLoad = Array.from(sportMap.values()).reduce(
        (sum, e) => sum + e.completed + e.pending,
        0,
      );

      return { day, sportMap, totalLoad };
    });

    const maxLoad = Math.max(...dailyData.map((d) => d.totalLoad), 1);
    // Narrow weekday initials (Mon→Sun) in the UI language; 2024-01-01 is a Monday.
    const weekdayFmt = new Intl.DateTimeFormat(uiLocale(), { weekday: 'narrow' });
    const DAY_LABELS = Array.from({ length: 7 }, (_, i) =>
      weekdayFmt.format(new Date(2024, 0, 1 + i)),
    );

    dailyData.forEach((d, i) => {
      const x = i * barSlot + barSlot * 0.15;
      const bw = barSlot * 0.7;
      const totalBarH = chartH * (d.totalLoad / maxLoad);

      // Stack sport segments bottom-up
      let y = H - marginB;
      const sportEntries = Array.from(d.sportMap.entries());

      for (const [sport, entry] of sportEntries) {
        const color = getSportColor(styles, sport);

        // Completed portion (solid)
        if (entry.completed > 0) {
          const segH = chartH * (entry.completed / maxLoad);
          ctx.globalAlpha = 1;
          ctx.fillStyle = color;
          ctx.fillRect(x, y - segH, bw, segH);
          y -= segH;
        }

        // Pending portion (translucent)
        if (entry.pending > 0) {
          const segH = chartH * (entry.pending / maxLoad);
          ctx.globalAlpha = 0.25;
          ctx.fillStyle = color;
          ctx.fillRect(x, y - segH, bw, segH);
          y -= segH;
        }
      }

      // Load value label inside bar (if wide enough)
      if (d.totalLoad > 0 && totalBarH > 16 && bw > 20) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(Math.round(d.totalLoad).toString(), x + bw / 2, H - marginB - totalBarH + 2);
      }

      // Today marker
      if (d.day.isToday) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff';
        ctx.fillRect(x, H - marginB, bw, 2);
      }

      // Day label
      ctx.globalAlpha = d.day.isToday ? 1 : 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.font = `${d.day.isToday ? 'bold ' : ''}10px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(DAY_LABELS[i], x + bw / 2, H - 3);
    });

    ctx.globalAlpha = 1;
  }
}
