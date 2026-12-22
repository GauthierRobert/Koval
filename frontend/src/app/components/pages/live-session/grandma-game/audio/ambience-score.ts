/**
 * The ride's own piano pieces, written for it: slow waltzes with more air than notes. A note is
 * [beat, MIDI pitch, beats held, loudness 0..1]; three beats a bar.
 */
export type Note = readonly [beat: number, pitch: number, length: number, loud: number];

export interface Piece {
  /** Seconds a beat. */
  beat: number;
  notes: readonly Note[];
}

type Bar = readonly (readonly [beat: number, pitch: number, length: number])[];

/** The left hand: a low note, then two of the chord above it, let ring through the bar. */
function waltz(chords: readonly (readonly [number, number, number])[]): Note[] {
  return chords.flatMap(([low, mid, high], bar): Note[] => [
    [bar * 3, low, 3, 0.42],
    [bar * 3 + 1, mid, 2, 0.26],
    [bar * 3 + 2, high, 1.4, 0.24],
  ]);
}

function sing(bars: readonly Bar[], loud = 0.62): Note[] {
  return bars.flatMap((bar, i) =>
    bar.map(([beat, pitch, length]): Note => [i * 3 + beat, pitch, length, loud]),
  );
}

/** In D: a road that opens. */
const ROAD: Piece = {
  beat: 0.86,
  notes: [
    ...waltz([
      [43, 59, 62],
      [45, 57, 64],
      [42, 57, 61],
      [47, 59, 62],
      [43, 59, 62],
      [42, 57, 62],
      [40, 55, 62],
      [45, 57, 61],
      [43, 59, 62],
      [45, 57, 64],
      [42, 57, 61],
      [47, 59, 66],
      [40, 55, 59],
      [45, 55, 61],
      [38, 57, 62],
      [38, 57, 66],
    ]),
    ...sing([
      [
        [0, 78, 2],
        [2, 76, 1],
      ],
      [
        [0, 73, 2],
        [2, 76, 1],
      ],
      [[0, 69, 3]],
      [
        [1, 71, 1],
        [2, 74, 1],
      ],
      [
        [0, 76, 1.5],
        [1.5, 74, 0.5],
        [2, 71, 1],
      ],
      [[0, 69, 3]],
      [
        [0, 67, 1],
        [1, 69, 1],
        [2, 71, 1],
      ],
      [[0, 69, 3]],
      [
        [0, 78, 2],
        [2, 79, 1],
      ],
      [
        [0, 76, 2],
        [2, 73, 1],
      ],
      [
        [0, 81, 2],
        [2, 78, 1],
      ],
      [[0, 74, 3]],
      [
        [0, 71, 1],
        [1, 74, 1],
        [2, 79, 1],
      ],
      [
        [0, 78, 1.5],
        [1.5, 76, 0.5],
        [2, 73, 1],
      ],
      [[0, 74, 3]],
      [],
    ]),
  ],
};

/** In F: water, clouds going by. */
const WATER: Piece = {
  beat: 0.98,
  notes: [
    ...waltz([
      [41, 57, 64],
      [41, 57, 62],
      [46, 58, 65],
      [48, 58, 64],
      [38, 57, 65],
      [43, 58, 62],
      [46, 58, 62],
      [41, 57, 60],
    ]),
    ...sing(
      [
        [[1, 72, 2]],
        [
          [0, 77, 1],
          [1, 76, 1],
          [2, 72, 1],
        ],
        [[0, 74, 3]],
        [
          [1, 70, 1],
          [2, 72, 1],
        ],
        [[0, 69, 3]],
        [
          [1, 74, 1],
          [2, 70, 1],
        ],
        [
          [0, 67, 1.5],
          [1.5, 69, 0.5],
          [2, 70, 1],
        ],
        [[0, 69, 3]],
      ],
      0.55,
    ),
  ],
};

/** In E minor: high moors, cold air. */
const MOOR: Piece = {
  beat: 0.94,
  notes: [
    ...waltz([
      [40, 55, 59],
      [38, 57, 62],
      [36, 55, 64],
      [43, 59, 62],
      [45, 57, 60],
      [40, 55, 66],
      [36, 57, 64],
      [47, 57, 66],
      [40, 55, 59],
      [40, 59, 64],
    ]),
    ...sing(
      [
        [
          [0, 71, 2],
          [2, 74, 1],
        ],
        [
          [0, 78, 1],
          [1, 76, 2],
        ],
        [
          [1, 71, 1],
          [2, 69, 1],
        ],
        [[0, 71, 3]],
        [
          [0, 72, 1],
          [1, 76, 1],
          [2, 72, 1],
        ],
        [
          [0, 71, 2],
          [2, 67, 1],
        ],
        [
          [0, 69, 1.5],
          [1.5, 67, 0.5],
          [2, 64, 1],
        ],
        [[0, 66, 3]],
        [[0, 64, 3]],
        [],
      ],
      0.55,
    ),
  ],
};

export const PIECES = { road: ROAD, water: WATER, moor: MOOR } as const;
export type PieceId = keyof typeof PIECES;

/** How long a piece lasts, its last notes ringing out, seconds. */
export const lengthOf = (piece: Piece): number =>
  Math.max(...piece.notes.map(([beat, , length]) => (beat + length) * piece.beat)) + 4;
