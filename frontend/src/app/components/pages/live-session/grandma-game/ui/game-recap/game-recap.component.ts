import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import type { UiIconName } from '../../../../../shared/icon/ui-icon.shapes';
import { formatTimeHMS } from '../../../../../shared/format/format.utils';
import { BADGES } from '../../engine/career';
import { wonderKey } from '../../engine/wonders';
import { badgeKey, type RideOutcome } from '../../ride-progress';
import {
  type MomentKind,
  profileArea,
  profilePoint,
  type RideHighlights,
  traceLine,
  tracePoint,
} from '../../ride-highlights';

/** The map and the profile are drawn in boxes of these sizes (SVG units). */
const MAP_W = 200;
const MAP_H = 120;
const PROFILE_W = 300;
const PROFILE_H = 56;
/** Shorter than this, the ride's line says nothing worth a map, metres. */
const MIN_ROUTE_M = 1000;

/** Icon of each kind of moment, on the map's legend and the pictures' captions. */
const MOMENT_ICON: Record<MomentKind, UiIconName> = {
  summit: 'mountain',
  record: 'trophy',
  caught: 'rocket',
  escaped: 'rocket',
  ghost: 'ghost',
};

interface Mark {
  kind: MomentKind;
  x: number;
  y: number;
}

/** The ride's highlights ready to draw. */
interface HighlightView {
  line: string;
  start: { x: number; y: number } | null;
  end: { x: number; y: number } | null;
  area: string;
  mapMarks: Mark[];
  profileMarks: Mark[];
  legend: { kind: MomentKind; icon: UiIconName; count: number }[];
  shots: { kind: MomentKind; icon: UiIconName; url: string; km: string }[];
}

/** The ride with grandma in a few numbers, shown with the workout summary when it ends. */
@Component({
  selector: 'app-game-recap',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './game-recap.component.html',
  styleUrl: './game-recap.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameRecapComponent {
  @Input({ required: true }) recap!: RideOutcome;

  /** The ride's line, its moments and pictures; null: none were kept. */
  @Input() set highlights(highlights: RideHighlights | null) {
    this.view = highlights ? highlightView(highlights) : null;
  }
  view: HighlightView | null = null;

  readonly mapBox = `0 0 ${MAP_W} ${MAP_H}`;
  readonly profileBox = `0 0 ${PROFILE_W} ${PROFILE_H}`;
  readonly profileH = PROFILE_H;

  /** Badges won on this ride, with their icon. */
  get badges(): { key: string; icon: (typeof BADGES)[number]['icon'] }[] {
    return BADGES.filter((b) => this.recap.badges.includes(b.id)).map((b) => ({
      key: badgeKey(b.id),
      icon: b.icon,
    }));
  }

  /** The wonders met on this ride, with their plate of the book. */
  get wonders(): { key: string; picture: string }[] {
    return this.recap.wonders.map((id) => ({
      key: wonderKey(id),
      picture: `assets/ride/wonders/${id}.webp`,
    }));
  }

  get bestStreak(): string {
    return formatTimeHMS(Math.floor(this.recap.bestStreak));
  }

  get ghostGap(): number {
    return Math.round(Math.abs(this.recap.ghostLead ?? 0));
  }
}

function highlightView(h: RideHighlights): HighlightView | null {
  const first = h.points[0];
  const last = h.points[h.points.length - 1];
  const routed = !!first && last.d - first.d >= MIN_ROUTE_M;
  if (!routed && !h.shots.length) return null;
  const mapMarks: Mark[] = [];
  const profileMarks: Mark[] = [];
  const counts = new Map<MomentKind, number>();
  for (const m of h.moments) {
    counts.set(m.kind, (counts.get(m.kind) ?? 0) + 1);
    const onMap = tracePoint(h.points, m.d, MAP_W, MAP_H);
    if (onMap) mapMarks.push({ kind: m.kind, ...onMap });
    const onProfile = profilePoint(h.points, m.d, PROFILE_W, PROFILE_H);
    if (onProfile) profileMarks.push({ kind: m.kind, ...onProfile });
  }
  return {
    line: routed ? traceLine(h.points, MAP_W, MAP_H) : '',
    start: routed ? tracePoint(h.points, first.d, MAP_W, MAP_H) : null,
    end: routed ? tracePoint(h.points, last.d, MAP_W, MAP_H) : null,
    area: profileArea(h.points, PROFILE_W, PROFILE_H),
    mapMarks,
    profileMarks,
    legend: [...counts].map(([kind, count]) => ({ kind, icon: MOMENT_ICON[kind], count })),
    shots: h.shots.map((s) => ({
      kind: s.kind,
      icon: MOMENT_ICON[s.kind],
      url: s.url,
      km: (s.d / 1000).toFixed(1),
    })),
  };
}
