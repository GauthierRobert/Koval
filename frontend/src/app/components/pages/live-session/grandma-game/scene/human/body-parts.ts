import { PartSpec, Ring } from './skinned-body';

/**
 * Anatomical cross-sections of the body parts, in metres, for an adult of about 1.78 m.
 * `BodyShape` stretches them into a lean racer or a round grandma. Material slots:
 * `top` (jersey / cardigan), `hem` (its lower part, round the waist), `bottom` (bib shorts / skirt lining), `sleeve`, `skin`,
 * `legwear` (bare legs or tights), `sock`, `shoe`, `glove`.
 */

export interface BodyShape {
  /** Whole-body girth. */
  girth: number;
  hips: number;
  waist: number;
  /** Ribcage and bust. */
  chest: number;
  /** Width across the shoulder blades. */
  shoulders: number;
  /** Limb muscle: calves, quads, deltoids. */
  muscle: number;
}

export interface Clothing {
  /** Where the shorts / skirt lining stop on the leg (fraction of the thigh). */
  shortsTo: number;
  /** Where the sleeve stops on the arm: upper arm (0..1) or forearm (1..2). */
  sleeveTo: number;
  /** Sock height on the shin, measured up from the ankle (fraction of the shin). */
  sockHeight: number;
  /** Gloved hands (cycling mitts) or bare. */
  gloves: boolean;
  /** Legs: bare skin (`skin`) or tights (`legwear`). */
  legs: 'skin' | 'legwear';
}

const r = (t: number, rx: number, rz: number, slot: string, dz = 0, dx = 0): Ring => ({
  t,
  rx,
  rz,
  dz,
  dx,
  slot,
});

export function bodyParts(shape: BodyShape, clothes: Clothing): PartSpec[] {
  const g = shape.girth;
  const m = shape.muscle;
  /** Leg chain: thigh 0..1, shin 1..2. */
  const legSlot = (t: number) =>
    t < clothes.shortsTo ? 'bottom' : t > 2 - clothes.sockHeight ? 'sock' : clothes.legs;
  /** Arm chain: upper arm 0..1, forearm 1..2. */
  const armSlot = (t: number) => (t < clothes.sleeveTo ? 'sleeve' : 'skin');
  const hand = clothes.gloves ? 'glove' : 'skin';

  // Trunk: crotch to the base of the neck, one surface over the pelvis (0..1) and chest
  // (1..2) bones.
  const H = shape.hips * g;
  const W = shape.waist * g;
  const C = shape.chest * g;
  const S = shape.shoulders * g;
  const trunk: PartSpec = {
    bones: ['pelvis', 'chest'],
    side: 1,
    child: 'neck',
    squareness: 2.4,
    closeStart: true,
    closeEnd: true,
    rings: [
      r(-0.2, 0.09 * H, 0.06 * H, 'bottom', 0.05),
      r(-0.1, 0.145 * H, 0.1 * H, 'bottom', 0.018),
      r(0.05, 0.165 * H, 0.118 * H, 'bottom', -0.012),
      r(0.3, 0.158 * H, 0.11 * H, 'bottom', -0.01),
      r(0.62, 0.146 * W, 0.1 * W, 'hem', 0.004),
      r(0.95, 0.142 * W, 0.098 * W, 'top', 0.006),
      r(1.2, 0.152 * C, 0.108 * C, 'top', 0.01),
      r(1.48, 0.168 * C, 0.118 * C, 'top', 0.014),
      r(1.7, 0.172 * S, 0.11 * C, 'top', 0.006),
      r(1.84, 0.158 * S, 0.096 * C, 'top', -0.004),
      r(1.94, 0.12 * S, 0.078, 'top', -0.008),
      r(2.0, 0.075, 0.062, 'top', -0.006),
      r(2.03, 0.058, 0.055, 'top', -0.004),
    ],
  };
  const neck: PartSpec = {
    bones: ['neck'],
    side: 1,
    parent: 'chest',
    child: 'head',
    closeEnd: true,
    rings: [
      r(-0.5, 0.06 * g, 0.058 * g, 'skin', -0.004),
      r(0, 0.054 * g, 0.054 * g, 'skin', -0.004),
      r(0.6, 0.05 * g, 0.052 * g, 'skin', -0.002),
      r(1.25, 0.048 * g, 0.05 * g, 'skin'),
    ],
  };

  const limbs: PartSpec[] = [];
  for (const side of [1, -1] as const) {
    const sfx = side === 1 ? 'R' : 'L';
    // t, rx, rz, dz (front). Thigh 0..1, knee at 1 (a little wider: the knee cap, and it
    // keeps its volume when bent), shin 1..2 with the calf behind.
    const legRings: [number, number, number, number][] = [
      [-0.08, 0.078, 0.084, -0.012],
      [0.04, 0.088, 0.092, 0],
      [0.22, 0.083 * m, 0.086 * m, 0.008],
      [0.48, 0.073 * m, 0.077 * m, 0.008],
      [0.74, 0.06 * m, 0.064 * m, 0.004],
      [0.9, 0.054, 0.058, 0.004],
      [1.0, 0.058, 0.064, 0.008],
      [1.12, 0.052, 0.058, 0.002],
      [1.3, 0.054 * m, 0.064 * m, -0.014],
      [1.55, 0.045 * m, 0.05 * m, -0.01],
      [1.78, 0.034, 0.036, -0.002],
      [1.94, 0.031, 0.033, 0],
      [2.04, 0.032, 0.034, 0],
    ];
    limbs.push({
      bones: [`thigh${sfx}`, `shin${sfx}`],
      side,
      parent: 'pelvis',
      child: `foot${sfx}`,
      closeStart: true,
      closeEnd: true,
      rings: legRings.map(([t, rx, rz, dz]) => r(t, rx * g, rz * g, legSlot(t), dz)),
    });
    // Foot: ankle to toes; the bone points forward, so `dz` is up and `rz` the height.
    limbs.push({
      bones: [`foot${sfx}`],
      side,
      parent: `shin${sfx}`,
      closeStart: true,
      closeEnd: true,
      squareness: 2.6,
      rings: [
        r(-0.32, 0.034, 0.04, 'shoe', -0.013),
        r(-0.15, 0.04, 0.052, 'shoe', -0.001),
        r(0.2, 0.045, 0.045, 'shoe', 0.001),
        r(0.6, 0.046, 0.034, 'shoe', 0.004),
        r(0.95, 0.038, 0.024, 'shoe', 0.012),
        r(1.1, 0.022, 0.016, 'shoe', 0.015),
      ],
    });
    // Upper arm 0..1 (deltoid tucked under the shoulder, biceps), elbow at 1 (its point
    // behind), forearm 1..2 slimming to the wrist.
    const armRings: [number, number, number, number][] = [
      [-0.16, 0.044, 0.05, -0.006],
      [0.0, 0.058 * m, 0.058 * m, 0.004],
      [0.14, 0.056 * m, 0.058 * m, 0.006],
      [0.42, 0.046 * m, 0.05 * m, 0.006],
      [0.7, 0.042 * m, 0.045 * m, 0.006],
      [0.9, 0.039, 0.04, 0],
      [1.0, 0.041, 0.044, -0.004],
      [1.14, 0.04 * m, 0.038 * m, -0.004],
      [1.32, 0.041 * m, 0.036 * m, -0.004],
      [1.65, 0.033, 0.028, 0],
      [1.92, 0.027, 0.02, 0],
      [2.02, 0.028, 0.021, 0],
    ];
    limbs.push({
      bones: [`upperArm${sfx}`, `forearm${sfx}`],
      side,
      parent: 'chest',
      child: `hand${sfx}`,
      closeStart: true,
      rings: armRings.map(([t, rx, rz, dz]) => r(t, rx * g, rz * g, armSlot(t), dz)),
    });
    // Hand wrapped round the bar: a flat palm curling into the fingers.
    limbs.push({
      bones: [`hand${sfx}`],
      side,
      parent: `forearm${sfx}`,
      closeEnd: true,
      squareness: 2.4,
      rings: [
        r(-0.15, 0.028, 0.021, hand),
        r(0.2, 0.04, 0.022, hand, 0.002),
        r(0.6, 0.044, 0.024, hand, 0.006),
        r(0.95, 0.04, 0.026, hand, 0.004),
        r(1.2, 0.032, 0.022, 'skin', -0.004),
        r(1.35, 0.02, 0.016, 'skin', -0.01),
      ],
    });
  }
  return [trunk, neck, ...limbs];
}
