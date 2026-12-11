/**
 * Where everything is at the instant a frame is drawn. The ride itself (physics, grandma,
 * cookies, events) is the game's and runs on the page; it tells the world a few times a
 * second where the riders are and how fast they go, and the world carries them on at that
 * speed until the next report. So the picture moves on every screen refresh, on its own
 * thread, however busy the page is. Pure: no canvas, no Angular.
 */
import type { CookieState } from '../engine/cookie-trail';
import type { EventKind } from '../engine/race-events';
import { Course, EMPTY_COURSE, cobbledAt, elevationAt, headingAt } from './sketch-course';
import { reverseCourse } from './sketch-reverse';

/** Climbs look steeper than they are, as in any good drawing. */
export const RELIEF = 1.5;

export type CameraMode = 'chase' | 'side' | 'moto' | 'drone' | 'front' | 'cinematic';
export const CAMERA_MODES: readonly CameraMode[] = [
  'chase',
  'side',
  'moto',
  'drone',
  'front',
  'cinematic',
];

/** Where the camera sits behind the riders and how high the horizon is on screen. */
export interface CameraPose {
  back: number;
  height: number;
  /** Share of the screen height above the horizon. */
  horizon: number;
  /** Metres the camera stands to the right of the riders, turned to keep them in the middle. */
  side: number;
}

const POSES: Record<Exclude<CameraMode, 'cinematic'>, CameraPose> = {
  chase: { back: 6.5, height: 2.3, horizon: 0.4, side: 0 },
  side: { back: 6, height: 1.7, horizon: 0.42, side: 4.4 },
  moto: { back: 4.6, height: 1.55, horizon: 0.43, side: 0 },
  drone: { back: 13, height: 7.5, horizon: 0.3, side: 0 },
  // In front of the riders, looking back at them: drawn on the road ridden the other way.
  front: { back: 7.5, height: 1.8, horizon: 0.4, side: 0 },
};
/** The nearest any camera comes: riders are baked for that size. */
export const NEAREST_BACK_M = POSES.moto.back;
const CINEMATIC: readonly (keyof typeof POSES)[] = ['chase', 'drone', 'side', 'front', 'moto'];
const CINEMATIC_SHOT_S = 18;
const POSE_SETTLE_S = 1.2;
/** The camera backs off for grandma up to this far behind the rider, metres. */
const MAX_BEHIND_M = 9;

/** A cookie as the ride reports it. */
export interface CookieReport {
  id: number;
  /** Metres ahead of the rider when reported. */
  ahead: number;
  lateral: number;
  state: CookieState;
  /** Seconds since it was picked up or snatched. */
  age: number;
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
  boosting: boolean;
  paused: boolean;
  /** Grandma's words, translated; null: silent. */
  speech: string | null;
  /** The banner that closes the workout block: metres ahead and its words; null: none. */
  banner: { ahead: number; label: string } | null;
  events: EventReport[];
  cookies: CookieReport[];
  /** Rolling-resistance factor of the surface (cobbles > 1). */
  surface: number;
}

/** The world at one instant, ready to draw. */
export interface WorldView {
  /** The road to draw: the route, or the route ridden the other way for the front view. */
  course: Course;
  /** Seen from in front of the riders: they face the camera. */
  front: boolean;
  /** The rider's place on that road, metres. */
  riderD: number;
  /** Camera height over the datum, metres, and its pose. */
  camY: number;
  pose: CameraPose;
  /** Direction of the road under the rider, radians. */
  heading: number;
  crank: number;
  grandmaCrank: number;
  grandmaGap: number;
  ghostGap: number | null;
  speed: number;
  effort: number;
  /** Seconds of riding, for animations. */
  time: number;
  boosting: boolean;
  speech: string | null;
  /** The banner closing the workout block, metres ahead of the rider; null: none. */
  banner: { ahead: number; label: string } | null;
  paused: boolean;
  events: readonly EventReport[];
  cookies: readonly CookieReport[];
  /** Metres ridden since the cookies were reported. */
  cookieShift: number;
}

/** The camera's height settles on the road's in about this long. */
const CAM_SETTLE_S = 0.1;
/** A report older than this is not carried on: the ride has stalled (hidden tab, debugger). */
const MAX_CARRY_S = 0.35;
/** Farther than this in one frame is a new lap or another ride: cut, do not glide. */
const JUMP_M = 40;
const FRONT_WRAP_M = 60;
type Banner = WorldView['banner'];
const BANNER_SETTLE_S = 4;
const BANNER_GONE_M = 30;
const MAX_FRAME_S = 0.1;

export class SketchWorld {
  private course: Course = EMPTY_COURSE;
  private reversed: Course = EMPTY_COURSE;
  private shot: keyof typeof POSES = 'chase';
  private banner: Banner = null;
  private bannerSeenAt = 0;
  private state: RideState | null = null;
  private mode: CameraMode = 'chase';
  private pose: CameraPose = { ...POSES.chase };
  private lastNow = Number.NaN;
  private lastD = Number.NaN;
  private camY = 0;
  private crank = 0;
  private grandmaCrank = 0;
  private rpm = 0;
  private effort = 0;
  private time = 0;

  setCourse(course: Course): void {
    this.course = course;
    this.reversed = reverseCourse(course);
    this.banner = null;
    this.lastD = Number.NaN;
  }

  setState(state: RideState): void {
    this.state = state;
  }

  setCamera(mode: CameraMode): void {
    this.mode = mode;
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
    const shot =
      this.mode === 'cinematic'
        ? CINEMATIC[Math.floor(this.time / CINEMATIC_SHOT_S) % CINEMATIC.length]
        : this.mode;
    const front = shot === 'front';
    const jumped = !(Math.abs(riderD - this.lastD) <= JUMP_M);
    // The camera never swings round the riders: to and from the front view is a cut.
    const turned = front !== (this.shot === 'front');
    this.lastD = riderD;
    this.shot = shot;
    this.settlePose(dt, turned || (jumped && this.mode !== 'cinematic'));
    const drawn = front ? this.reversed : course;
    let d = front ? course.length - riderD : riderD;
    // Near the start of the reversed lap, the same place one lap on: road behind the camera.
    if (front && course.loop && d < FRONT_WRAP_M) d += course.length;
    let roadY = elevationAt(drawn, d - this.pose.back) * RELIEF + this.pose.height;
    if (!state.paused) {
      this.time += dt;
      const rpm = state.cadence > 0 ? state.cadence : state.speed > 1 ? 85 : 0;
      this.rpm += (rpm - this.rpm) * Math.min(1, dt / 1.5);
      this.crank += (this.rpm / 60) * Math.PI * 2 * dt;
      this.grandmaCrank += ((state.speed > 1 ? 88 : 0) / 60) * Math.PI * 2 * dt;
      this.effort += (state.effort - this.effort) * Math.min(1, dt / 2);
      // Cobbles rattle the picture.
      if (state.surface > 1 && cobbledAt(course, riderD))
        roadY += Math.sin(this.time * 61) * 0.012 * Math.min(1, state.speed / 4);
    }
    this.camY =
      jumped || turned
        ? roadY
        : this.camY + (roadY - this.camY) * (1 - Math.exp(-dt / CAM_SETTLE_S));
    const gap = state.grandmaLead + state.leadRate * carry;
    return {
      course: drawn,
      front,
      riderD: d,
      camY: this.camY,
      pose: this.pose,
      heading: headingAt(drawn, d),
      crank: this.crank,
      grandmaCrank: this.grandmaCrank,
      // Seen from the front, who is ahead is nearer the camera.
      grandmaGap: front ? -gap : gap,
      ghostGap: front && state.ghostGap !== null ? -state.ghostGap : state.ghostGap,
      speed: state.paused ? 0 : state.speed,
      effort: this.effort,
      time: this.time,
      boosting: state.boosting,
      speech: state.speech,
      banner: front ? null : this.placeBanner(state, dt, riderD, jumped),
      paused: state.paused,
      events: state.events,
      cookies: state.cookies,
      cookieShift: state.speed * carry,
    };
  }

  /**
   * The banner stands still on the road: it comes nearer by what the riders really moved
   * (however long the frame took), and only slides slowly toward where the block will end
   * when their speed changes.
   */
  private placeBanner(state: RideState, dt: number, riderD: number, cut: boolean): Banner {
    const moved = riderD - this.bannerSeenAt;
    this.bannerSeenAt = riderD;
    const old = this.banner && !cut ? this.banner.ahead - moved : null;
    if (state.banner) {
      const wanted = state.banner.ahead - (riderD - state.riderD);
      const ahead =
        old === null ? wanted : old + (wanted - old) * (1 - Math.exp(-dt / BANNER_SETTLE_S));
      this.banner = { ahead, label: state.banner.label };
    } else if (this.banner) {
      // Passed: it stays behind until it leaves the picture.
      this.banner = old !== null && old > -BANNER_GONE_M ? { ...this.banner, ahead: old } : null;
    }
    return this.banner;
  }

  private settlePose(dt: number, cut: boolean): void {
    const wanted = POSES[this.shot];
    const k = cut ? 1 : 1 - Math.exp(-dt / POSE_SETTLE_S);
    // Grandma dropped behind: the camera backs off to keep her in the picture.
    const behind = Math.min(MAX_BEHIND_M, Math.max(0, -(this.state?.grandmaLead ?? 0) - 1));
    const back = wanted.back + behind * 0.8;
    this.pose = {
      back: this.pose.back + (back - this.pose.back) * k,
      height: this.pose.height + (wanted.height - this.pose.height) * k,
      horizon: this.pose.horizon + (wanted.horizon - this.pose.horizon) * k,
      side: this.pose.side + (wanted.side - this.pose.side) * k,
    };
  }
}
