/**
 * Where everything is at the instant a frame is drawn. The ride itself (physics, grandma,
 * events) is the game's and runs on the page; it tells the world a few times a
 * second where the riders are and how fast they go, and the world carries them on at that
 * speed until the next report. So the picture moves on every screen refresh, on its own
 * thread, however busy the page is. Pure: no canvas, no Angular.
 */
import type { EventKind } from '../engine/race-events';
import { Course, EMPTY_COURSE, cobbledAt, elevationAt, headingAt } from './sketch-course';
import type { RiderPose } from './sketch-rider-art';

/** Climbs look steeper than they are, as in any good drawing. */
export const RELIEF = 1.5;

/** Where the camera sits behind the riders and how high the horizon is on screen. */
export interface CameraPose {
  back: number;
  height: number;
  /** Share of the screen height above the horizon. */
  horizon: number;
}

/** Behind the riders, a little above them. */
const CHASE: CameraPose = { back: 6.5, height: 2.3, horizon: 0.4 };
/** The nearest the camera comes: riders are baked for that size. */
export const NEAREST_BACK_M = CHASE.back;
const POSE_SETTLE_S = 1.2;
/**
 * On a wall or down one, the camera keeps the riders in the picture: never less than this
 * above the road under them (or they climb into the sky), never more (or they sink under
 * the screen), and always clear of the ground it stands on.
 */
const MIN_OVER_RIDERS_M = 1.25;
/** Higher than this down a descent and the riders' wheels sit behind the dials at the bottom. */
const MAX_OVER_RIDERS_M = 2.45;
const MIN_OVER_GROUND_M = 0.6;

/**
 * The camera's height over the datum: `height` above the road where it stands, brought
 * back toward the riders' road when the slope between the two would lose them.
 * `groundY` and `ridersY` are drawn heights (relief included) under the camera and the riders.
 */
export function cameraHeight(groundY: number, ridersY: number, height: number): number {
  const framed = Math.min(
    Math.max(groundY + height, ridersY + MIN_OVER_RIDERS_M),
    ridersY + MAX_OVER_RIDERS_M,
  );
  return Math.max(framed, groundY + MIN_OVER_GROUND_M);
}
/** The camera backs off for grandma or the ghost up to this far behind the rider, metres. */
const MAX_BEHIND_M = 9;
/**
 * Farther behind than `MAX_BEHIND_M` a rider dissolves before her wheels go under the dials,
 * over `BEHIND_FADE_M` metres (the renderer's `RIDER_FADE_M`), and once she has, the camera
 * comes home: by `HOME_BEHIND_M` behind it is back where it usually is.
 */
export const BEHIND_FADE_M = 1.5;
const GONE_BEHIND_M = MAX_BEHIND_M + BEHIND_FADE_M;
const HOME_BEHIND_M = 18;

/**
 * How far the camera backs off for a rider `behind` metres behind the player: by as much
 * while she can be kept in the picture, so she is never nearer to the lens than the riders
 * usually are (nearer, her wheels go under the bottom of the screen); not at all once she is
 * long gone, or the player would ride small in the distance for as long as she trails.
 */
export function backOff(behind: number): number {
  if (behind <= MAX_BEHIND_M) return Math.max(0, behind);
  const t = Math.min(1, Math.max(0, (behind - GONE_BEHIND_M) / (HOME_BEHIND_M - GONE_BEHIND_M)));
  return MAX_BEHIND_M * (1 - t * t * (3 - 2 * t));
}
/**
 * On a wall the camera looks up it. Up to `TILT_FROM` (a drawn slope, relief included) the
 * riders climb on the screen and the horizon stays put: that is what makes a climb look like
 * one. Steeper, the camera is as low behind them as it goes and the road ahead would rise to
 * the top of the screen: it tips up instead, by the slope in excess, until the riders are
 * back where they ride on the flat (`TILT_MOST`). A 25 % ramp keeps a sixth of sky.
 */
const TILT_FROM = (CHASE.height - MIN_OVER_RIDERS_M) / CHASE.back;
const TILT_MOST = TILT_FROM;
/** The slope the camera tips for is the mean one over this far ahead of the riders, metres. */
const TILT_AHEAD_M = 60;
const TILT_SETTLE_S = 0.6;

/** How far the camera tips up (a slope) for the drawn slope ahead of the riders. Pure. */
export function tiltFor(slope: number): number {
  return Math.min(TILT_MOST, Math.max(0, slope - TILT_FROM));
}

export interface EventReport {
  id: number;
  kind: EventKind;
  /** 0 at its start, 1 at its end. */
  progress: number;
}

/** What the ride reports, a few times a second or more. */
export interface RideState {
  /** When it was read, on the frame clock (see `FrameClock`), ms. */
  at: number;
  /** Rider's place on the lap, metres, and speed, m/s. */
  riderD: number;
  speed: number;
  /** Metres grandma is ahead (negative: behind), and how fast that changes, m/s. */
  grandmaLead: number;
  leadRate: number;
  /** Metres the ghost is ahead; null: none. */
  ghostGap: number | null;
  /** rpm (0: unknown). */
  cadence: number;
  /** Power over target (1: on target; 0: no target). */
  effort: number;
  /** Power over threshold (FTP), 0: unknown. The rider sprints out of the saddle when high. */
  intensity?: number;
  /** Where the power stands against the workout's target; null: no target to hold. */
  zone?: TargetZone | null;
  boosting: boolean;
  paused: boolean;
  /** Grandma's words, translated; null: silent. */
  speech: string | null;
  /** The banner that closes the workout block: metres ahead and its words; null: none. */
  banner: Banner | null;
  events: EventReport[];
  /** Rolling-resistance factor of the surface (cobbles > 1). */
  surface: number;
}

/** Power against the target, as the overlay tells it: on it, near it, over it, under it. */
export type TargetZone = 'zone' | 'close' | 'over' | 'low';

/**
 * The banner across the road at the end of a workout block: metres ahead and its words, and
 * what the next block asks painted on the tarmac just past it ("95%"; null: nothing).
 */
export interface Banner {
  ahead: number;
  label: string;
  paint?: string | null;
}

/** The world at one instant, ready to draw. */
export interface WorldView {
  course: Course;
  /** The rider's place on that road, metres. */
  riderD: number;
  /** Camera height over the datum, metres, and its pose. */
  camY: number;
  pose: CameraPose;
  /**
   * How far the camera looks up a wall, as a slope: everything on screen moves down by this
   * times the focal length (see `tiltFor`).
   */
  tilt: number;
  /** Direction of the road under the rider, radians. */
  heading: number;
  crank: number;
  grandmaCrank: number;
  grandmaGap: number;
  ghostGap: number | null;
  speed: number;
  effort: number;
  /** Where the power stands against the target; null: no target. */
  zone: TargetZone | null;
  /** Power over threshold, smoothed (0: unknown). */
  intensity: number;
  /** Seconds of riding, for animations. */
  time: number;
  /** How the player rides: seated, out of the saddle up a steep climb, tucked down a fast descent. */
  riderPose: RiderPose;
  boosting: boolean;
  speech: string | null;
  /** The banner closing the workout block, metres ahead of the rider; null: none. */
  banner: Banner | null;
  paused: boolean;
  events: readonly EventReport[];
}

/** The camera's height settles on the road's in about this long. */
const CAM_SETTLE_S = 0.1;
/** A report older than this is not carried on: the ride has stalled (hidden tab, debugger). */
const MAX_CARRY_S = 0.35;
/** Farther than this in one frame is a new lap or another ride: cut, do not glide. */
const JUMP_M = 40;
/**
 * Nothing was drawn for this long (the data view was up, the tab hidden): the next picture
 * is a cut too. Gliding on from where the camera stood then showed half a second of riders
 * drawn too high, back from the data view on a climb.
 */
const CUT_AFTER_S = 0.3;

/** A new riding pose is held at least this long, seconds. */
const POSE_HOLD_S = 1.5;
/** The slope under the riders is the mean one over this far either side, metres. */
const GRADE_SPAN_M = 15;
/** Standing from this gradient up at this speed or below, m/s; seated again below the next. */
const STAND_FROM = 0.075;
const STAND_UNTIL = 0.055;
const STAND_MAX_MS = 7.5;
/** Tucked from this gradient down at this speed or more, m/s; seated again past the next. */
const TUCK_FROM = -0.035;
const TUCK_UNTIL = -0.015;
const TUCK_MIN_MS = 11;
/** Out of the saddle at this share of threshold power or more; seated again under the next. */
export const SPRINT_FROM = 1.5;
const SPRINT_UNTIL = 1.3;

/** The road's gradient at `d`, rise over run (0.08: 8 %), over a few metres either side. Pure. */
export function gradeAt(course: Course, d: number): number {
  if (!course.length) return 0;
  const up = elevationAt(course, d + GRADE_SPAN_M) - elevationAt(course, d - GRADE_SPAN_M);
  return up / (GRADE_SPAN_M * 2);
}

/**
 * The pose after `now` for a rider on `grade` at `speed` m/s, pedalling at `cadence`, at
 * `intensity` times threshold power (0: unknown). A sprint stands, whatever the road. Pure.
 */
export function nextPose(
  now: RiderPose,
  grade: number,
  speed: number,
  cadence: number,
  intensity = 0,
): RiderPose {
  if (speed < 1) return 'seated';
  const pedalling = cadence > 0 || speed > 1;
  if (pedalling && intensity >= (now === 'standing' ? SPRINT_UNTIL : SPRINT_FROM))
    return 'standing';
  if (now === 'standing')
    return grade >= STAND_UNTIL && speed <= STAND_MAX_MS * 1.15 && pedalling ? now : 'seated';
  if (now === 'tuck') return grade <= TUCK_UNTIL && speed >= TUCK_MIN_MS * 0.85 ? now : 'seated';
  if (grade >= STAND_FROM && speed <= STAND_MAX_MS && pedalling) return 'standing';
  if (grade <= TUCK_FROM && speed >= TUCK_MIN_MS) return 'tuck';
  return 'seated';
}
const BANNER_SETTLE_S = 4;
const BANNER_GONE_M = 30;
const MAX_FRAME_S = 0.1;

export class SketchWorld {
  /** The rider asked for less motion: the cobbles do not shake the camera. */
  calm = false;
  private course: Course = EMPTY_COURSE;
  private banner: Banner | null = null;
  private bannerSeenAt = 0;
  private state: RideState | null = null;
  private pose: CameraPose = { ...CHASE };
  private lastNow = Number.NaN;
  private lastD = Number.NaN;
  private camY = 0;
  private tilt = 0;
  private crank = 0;
  private grandmaCrank = 0;
  private rpm = 0;
  private effort = 0;
  private intensity = 0;
  private time = 0;
  private riderPose: RiderPose = 'seated';
  /** When the pose last changed, seconds of riding: a pose is held a moment at least. */
  private poseSince = 0;

  /** Seconds ridden so far (the world's clock stops while the ride is paused). */
  get rideTime(): number {
    return this.time;
  }

  /** A new ride starts afresh; a further stretch of the same ride goes on without a cut. */
  setCourse(course: Course): void {
    const same = course.id === this.course.id;
    this.course = course;
    if (same) return;
    this.banner = null;
    this.lastD = Number.NaN;
  }

  setState(state: RideState): void {
    this.state = state;
  }

  /** The world at `now` (frame clock, ms). Null until the ride has reported once. */
  view(now: number): WorldView | null {
    const { course, state } = this;
    if (!state || !course.length) return null;
    const elapsed = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const dt = elapsed > 0 && elapsed < 1 ? Math.min(MAX_FRAME_S, elapsed) : 0;
    const carry = state.paused ? 0 : Math.min(MAX_CARRY_S, Math.max(0, (now - state.at) / 1000));
    const riderD = state.riderD + state.speed * carry;
    const jumped = !(Math.abs(riderD - this.lastD) <= JUMP_M) || !(elapsed <= CUT_AFTER_S);
    this.lastD = riderD;
    this.settlePose(dt, jumped);
    let roadY = cameraHeight(
      elevationAt(course, riderD - this.pose.back) * RELIEF,
      elevationAt(course, riderD) * RELIEF,
      this.pose.height,
    );
    if (!state.paused) {
      this.time += dt;
      const rpm = state.cadence > 0 ? state.cadence : state.speed > 1 ? 85 : 0;
      this.rpm += (rpm - this.rpm) * Math.min(1, dt / 1.5);
      this.crank += (this.rpm / 60) * Math.PI * 2 * dt;
      this.grandmaCrank += ((state.speed > 1 ? 88 : 0) / 60) * Math.PI * 2 * dt;
      this.effort += (state.effort - this.effort) * Math.min(1, dt / 2);
      this.intensity += ((state.intensity ?? 0) - this.intensity) * Math.min(1, dt / 0.8);
      // Cobbles rattle the picture.
      if (!this.calm && state.surface > 1 && cobbledAt(course, riderD))
        roadY += Math.sin(this.time * 61) * 0.012 * Math.min(1, state.speed / 4);
    }
    this.camY = jumped
      ? roadY
      : this.camY + (roadY - this.camY) * (1 - Math.exp(-dt / CAM_SETTLE_S));
    const ahead =
      ((elevationAt(course, riderD + TILT_AHEAD_M) - elevationAt(course, riderD)) * RELIEF) /
      TILT_AHEAD_M;
    const tilt = tiltFor(ahead);
    this.tilt = jumped
      ? tilt
      : this.tilt + (tilt - this.tilt) * (1 - Math.exp(-dt / TILT_SETTLE_S));
    const gap = state.grandmaLead + state.leadRate * carry;
    return {
      course,
      riderD,
      camY: this.camY,
      pose: this.pose,
      tilt: this.tilt,
      heading: headingAt(course, riderD),
      crank: this.crank,
      grandmaCrank: this.grandmaCrank,
      grandmaGap: gap,
      ghostGap: state.ghostGap,
      speed: state.paused ? 0 : state.speed,
      effort: this.effort,
      zone: state.paused ? null : (state.zone ?? null),
      intensity: this.intensity,
      time: this.time,
      riderPose: this.poseFor(state, riderD, jumped),
      boosting: state.boosting,
      speech: state.speech,
      banner: this.placeBanner(state, dt, riderD, jumped),
      paused: state.paused,
      events: state.events,
    };
  }

  /**
   * The banner stands still on the road: it comes nearer by what the riders really moved
   * (however long the frame took), and only slides slowly toward where the block will end
   * when their speed changes.
   */
  private placeBanner(state: RideState, dt: number, riderD: number, cut: boolean): Banner | null {
    const moved = riderD - this.bannerSeenAt;
    this.bannerSeenAt = riderD;
    const old = this.banner && !cut ? this.banner.ahead - moved : null;
    if (state.banner) {
      const wanted = state.banner.ahead - (riderD - state.riderD);
      const ahead =
        old === null ? wanted : old + (wanted - old) * (1 - Math.exp(-dt / BANNER_SETTLE_S));
      this.banner = { ...state.banner, ahead };
    } else if (this.banner) {
      // Passed: it stays behind until it leaves the picture.
      this.banner = old !== null && old > -BANNER_GONE_M ? { ...this.banner, ahead: old } : null;
    }
    return this.banner;
  }

  /**
   * Out of the saddle on a steep climb ridden slowly, tucked on a fast descent, seated
   * otherwise. Each way in has its way out a little lower, and a pose is held a moment, so
   * the rider does not flicker between two on a slope at the threshold.
   */
  private poseFor(state: RideState, d: number, cut: boolean): RiderPose {
    const grade = gradeAt(this.course, d);
    const pose = nextPose(
      this.riderPose,
      grade,
      state.paused ? 0 : state.speed,
      state.cadence,
      this.intensity,
    );
    if (pose !== this.riderPose && (cut || this.time - this.poseSince >= POSE_HOLD_S)) {
      this.riderPose = pose;
      this.poseSince = this.time;
    }
    return this.riderPose;
  }

  private settlePose(dt: number, cut: boolean): void {
    const k = cut ? 1 : 1 - Math.exp(-dt / POSE_SETTLE_S);
    // Grandma or the ghost dropped behind: the camera backs off (see `backOff`). The pose
    // settles late by `POSE_SETTLE_S`: it aims at where grandma will be by then, or she would
    // close in on the camera for as long as she is losing ground.
    const lead = (this.state?.grandmaLead ?? 0) + (this.state?.leadRate ?? 0) * POSE_SETTLE_S;
    const ghost = this.state?.ghostGap ?? 0;
    const back = CHASE.back + Math.max(backOff(-lead), backOff(-ghost));
    this.pose = {
      back: this.pose.back + (back - this.pose.back) * k,
      height: CHASE.height,
      horizon: CHASE.horizon,
    };
  }
}
