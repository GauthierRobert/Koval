import { signal } from '@angular/core';
import { formatTimeHMS } from '../../../../shared/format/format.utils';
import type { GameSession } from '../engine/game-session';
import { decimalIn } from '../game-typography';
import { REGIONS } from '../maps/world/world-regions';

/**
 * Photo mode: the frame on screen with a caption band (route, distance, time), saved as a
 * PNG by the browser. Nothing leaves the device.
 */
export interface PhotoCaption {
  title: string;
  /** Short facts, shown on one line under the title. */
  facts: string[];
  /** Small credit in the corner. */
  credit: string;
}

export function composePhoto(frame: HTMLCanvasElement, caption: PhotoCaption): HTMLCanvasElement {
  const context = frame.getContext('2d');
  if (!context) return frame;
  const { width, height } = frame;
  const unit = Math.max(12, Math.round(height / 36));
  const band = unit * 5;
  const shade = context.createLinearGradient(0, height - band, 0, height);
  shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
  context.fillStyle = shade;
  context.fillRect(0, height - band, width, band);
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  context.fillStyle = '#ffffff';
  context.textBaseline = 'alphabetic';
  context.font = `700 ${Math.round(unit * 1.5)}px ${font}`;
  context.fillText(caption.title, unit, height - unit * 2.3);
  context.font = `500 ${unit}px ${font}`;
  context.globalAlpha = 0.85;
  context.fillText(caption.facts.join('  ·  '), unit, height - unit);
  context.textAlign = 'right';
  context.fillText(caption.credit, width - unit, height - unit);
  context.globalAlpha = 1;
  return frame;
}

/** Hands the picture to the browser as a download. */
export function downloadCanvas(canvas: HTMLCanvasElement, fileName: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    // The download has started by the next task; the blob can go.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

interface RideFacts {
  distanceKm: number;
  rideSeconds: number;
  climbed: number;
}

/** The caption's words in the rider's language: the unit of the metres climbed. */
export interface PhotoWords {
  lang: string;
  climbed: string;
}

/** The ride so far as the caption writes it: distance, time (hours past the first), climb. */
export function photoFacts(ride: RideFacts, words: PhotoWords): string[] {
  return [
    `${decimalIn(words.lang, ride.distanceKm)} km`,
    formatTimeHMS(Math.floor(ride.rideSeconds)),
    `${Math.round(ride.climbed)} ${words.climbed}`,
  ];
}

/** Saves the ride's picture, captioned with the route and the ride so far. */
export function saveRidePhoto(
  frame: HTMLCanvasElement,
  route: { id: string; name: string },
  ride: RideFacts,
  words: PhotoWords,
): void {
  composePhoto(frame, { title: route.name, facts: photoFacts(ride, words), credit: 'Koval' });
  downloadCanvas(frame, `koval-${route.id}-${new Date().toISOString().slice(0, 10)}.png`);
}

/** How long the screen flashes white when a picture is taken, ms. */
const FLASH_MS = 250;

/**
 * Photo mode on a ride: saves the view on screen, captioned with the route and the ride so
 * far, and flashes the screen. `frame` gives the picture (null when there is none to take).
 */
export class RideCamera {
  readonly flash = signal(false);

  constructor(private readonly frame: () => Promise<HTMLCanvasElement | null>) {}

  /** True when a picture of `session`'s ride was saved. `say` translates a key into `lang`. */
  async snap(
    session: Pick<GameSession, 'region' | 'snapshot'>,
    say: (key: string) => string,
    lang: string,
  ): Promise<boolean> {
    const frame = await this.frame();
    if (!frame) return false;
    const region = REGIONS[session.region];
    saveRidePhoto(frame, { id: region.id, name: say(region.nameKey) }, session.snapshot(), {
      lang,
      climbed: say('GRANDMA_GAME.STAT_CLIMBED'),
    });
    this.flash.set(true);
    setTimeout(() => this.flash.set(false), FLASH_MS);
    return true;
  }
}
