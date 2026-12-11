import { Ctx, INK, PAPER } from './sketch-ink';

/** The rockets under grandma's saddle and their flames, drawn live (they flicker). */
export function flames(ctx: Ctx, time: number): void {
  for (const side of [-1, 1]) {
    const fx = side * 19;
    const tip = -34 + (Math.sin(time * 40 + side) * 0.5 + 0.5) * 24;
    ctx.beginPath();
    ctx.moveTo(fx - 6, -66);
    ctx.quadraticCurveTo(fx + side * 10, (tip - 66) / 2, fx + side * 3, tip);
    ctx.quadraticCurveTo(fx - side * 5, (tip - 66) / 2, fx + 6, -66);
    ctx.fillStyle = '#e8590c';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(fx - 3, -66);
    ctx.quadraticCurveTo(fx, (tip - 66) * 0.6 - 30, fx + 3, -66);
    ctx.fillStyle = '#ffd43b';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(fx, -74, 6, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

const SKIN = '#edc3a4';

/**
 * The face of a rider seen from the front, over the head drawn from behind, in rider
 * centimetres: sunglasses for the rider, round glasses for grandma, and a smile.
 */
export function face(ctx: Ctx, sway: number, grandma: boolean): void {
  ctx.save();
  ctx.translate(sway, 0);
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.fillStyle = SKIN;
  ctx.beginPath();
  ctx.ellipse(0, -152.5, 8.6, 8.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.lineWidth = 1.1;
  if (grandma) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 3.6, -154, 2.7, 2.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-0.9, -154);
    ctx.lineTo(0.9, -154);
    ctx.stroke();
    ctx.fillStyle = '#e59a8f';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 5.6, -150, 1.6, 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // A thick round-ended stroke: `roundRect` is missing from older browsers.
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(-4.8, -154.8);
    ctx.lineTo(4.8, -154.8);
    ctx.stroke();
    ctx.lineWidth = 1.1;
  }
  ctx.beginPath();
  ctx.arc(0, -150.5, 3.2, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.restore();
}
