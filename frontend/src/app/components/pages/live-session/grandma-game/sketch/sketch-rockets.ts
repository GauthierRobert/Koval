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
