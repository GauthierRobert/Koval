import { SwimEquipment } from '../../../models/training.model';

/** A sport a single block is executed in (a brick is split into legs of these). */
export type LegSport = 'SWIMMING' | 'CYCLING' | 'RUNNING';
export type SheetSport = LegSport | 'BRICK';

/** How a set line reads its repeat cycle: swim send-off, rest between reps, or one continuous effort. */
export type SheetCycleKind = 'SENDOFF' | 'REST' | 'CONTINUOUS' | 'NONE';

export interface SheetCycle {
  kind: SheetCycleKind;
  /** Send-off, rest or continuous time, formatted ("2:00", "12:00"). */
  time: string;
  /** Estimated rest left by a send-off, in seconds; null when unknown. */
  restSeconds: number | null;
  /** Rest target in absolute units ("138 W", "6:57 /km"); empty for passive rest. */
  restTarget: string;
}

/** One line of the set sheet: "10 × 100 Free @ 1:45 /100 m · on 2:00". */
export interface SheetLine {
  reps: number;
  /** Distance or duration of one repeat, formatted ("100", "12:00", "1 km"); empty for a multi-block set. */
  amount: string;
  /** User label of the block, empty when none. */
  label: string;
  /** Translation key of the stroke (swim), else null. */
  strokeKey: string | null;
  /** Translation key of the block type, used when there is no label and no stroke. */
  typeKey: string;
  description: string;
  /** Drills read as notes, set in italics. */
  italic: boolean;
  color: string;
  /** Target in absolute units ("225 W", "4:23 /km"); empty when the athlete has no reference value. */
  target: string;
  /** Target as a percentage ("90%", "50 → 75%"); empty when the block has no intensity. */
  targetPct: string;
  cycle: SheetCycle;
  /** Total of the line, formatted ("1,000 m", "46 min"). */
  total: string;
  /** Secondary total, such as the estimated distance of a timed run ("~7.4 km"). */
  totalSub: string;
  equipment: SwimEquipment[];
  cadence: number | null;
  /** Blocks of a multi-block set, one line each. */
  children: SheetLine[];
}

export type SheetSectionKind = 'WARMUP' | 'MAIN' | 'COOLDOWN' | 'LEG' | 'TRANSITION';

export interface SheetSection {
  kind: SheetSectionKind;
  /** Sport of a brick leg; null outside bricks. */
  legSport: LegSport | null;
  color: string;
  seconds: number;
  meters: number;
  /** Formatted section meta ("600 m · ~15 min"). */
  meta: string;
  lines: SheetLine[];
}

/** One segment of the split bar: by stroke (swim), by zone (bike, run) or by leg (brick). */
export interface SheetSplit {
  /** Translation key; when `label` is set it is shown instead. */
  key: string;
  label: string;
  color: string;
  value: number;
  display: string;
}

export interface SheetChartBar {
  weight: number;
  heightPct: number;
  color: string;
  clipPath: string;
}

export interface SheetChartGroup {
  weight: number;
  label: string;
  bars: SheetChartBar[];
}

export interface WorkoutSheet {
  sport: SheetSport;
  /** Unit the workout is written in: it leads the summary and sets the chart's width. */
  heroMode: 'DISTANCE' | 'DURATION';
  totalSeconds: number;
  totalMeters: number;
  mainSeconds: number;
  mainMeters: number;
  sections: SheetSection[];
  split: SheetSplit[];
  chart: SheetChartGroup[];
  /** Brick legs in order, for the summary ("Bike 55 min"). */
  legs: { sport: LegSport; seconds: number; meters: number }[];
}
