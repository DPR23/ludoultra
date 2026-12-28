import type { Color, Seat, Steps, TokenId } from './types';

/**
 * Board geometry on a 15 x 15 grid. `col`/`row` address the cell's top-left corner, so the visual
 * centre of a cell is (col + 0.5, row + 0.5). Rendering, AI and engine all read this one table.
 *
 *   green (1) | yellow (2)
 *   ----------+-----------
 *   red   (0) | blue   (3)
 */
export const GRID = 15;
export const TRACK_LENGTH = 52;
export const YARD: Steps = -1;
export const LAST_TRACK_STEP: Steps = 50;
export const FIRST_LANE_STEP: Steps = 51;
export const LAST_LANE_STEP: Steps = 55;
export const HOME: Steps = 56;

export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const TOKEN_IDS: readonly TokenId[] = [0, 1, 2, 3];
export const SEAT_COLORS: readonly [Color, Color, Color, Color] = ['red', 'green', 'yellow', 'blue'];
export const START_OFFSETS: readonly [number, number, number, number] = [0, 13, 26, 39];
/** Global track indices of the four start squares and the four star squares. */
export const START_CELLS: readonly number[] = [0, 13, 26, 39];
export const STAR_CELLS: readonly number[] = [8, 21, 34, 47];

export interface Cell { col: number; row: number }

const c = (col: number, row: number): Cell => ({ col, row });

/** Global track, clockwise, index 0 = red's start square. */
export const TRACK: readonly Cell[] = [
  c(6, 13), c(6, 12), c(6, 11), c(6, 10), c(6, 9),
  c(5, 8), c(4, 8), c(3, 8), c(2, 8), c(1, 8), c(0, 8),
  c(0, 7), c(0, 6),
  c(1, 6), c(2, 6), c(3, 6), c(4, 6), c(5, 6),
  c(6, 5), c(6, 4), c(6, 3), c(6, 2), c(6, 1), c(6, 0),
  c(7, 0), c(8, 0),
  c(8, 1), c(8, 2), c(8, 3), c(8, 4), c(8, 5),
  c(9, 6), c(10, 6), c(11, 6), c(12, 6), c(13, 6), c(14, 6),
  c(14, 7), c(14, 8),
  c(13, 8), c(12, 8), c(11, 8), c(10, 8), c(9, 8),
  c(8, 9), c(8, 10), c(8, 11), c(8, 12), c(8, 13), c(8, 14),
  c(7, 14), c(6, 14),
];

/** Home lane cells per seat, from the track inwards (steps 51..55). */
export const HOME_LANES: readonly (readonly Cell[])[] = [
  [c(7, 13), c(7, 12), c(7, 11), c(7, 10), c(7, 9)],
  [c(1, 7), c(2, 7), c(3, 7), c(4, 7), c(5, 7)],
  [c(7, 1), c(7, 2), c(7, 3), c(7, 4), c(7, 5)],
  [c(13, 7), c(12, 7), c(11, 7), c(10, 7), c(9, 7)],
];

/** Top-left corner of each 6 x 6 base. */
export const BASE_ORIGINS: readonly Cell[] = [c(0, 9), c(0, 0), c(9, 0), c(9, 9)];

/** Global track index for a token on the shared track, or null when it is in the yard, lane or home. */
export function globalCell(seat: Seat, steps: Steps): number | null {
  if (steps < 0 || steps > LAST_TRACK_STEP) return null;
  return (START_OFFSETS[seat] + steps) % TRACK_LENGTH;
}

export function isStartCell(global: number): boolean {
  return START_CELLS.includes(global);
}

export function isStarCell(global: number): boolean {
  return STAR_CELLS.includes(global);
}

export interface Point { x: number; y: number }

/** Yard parking spots (centre points, in cell units) inside each base. */
export function yardPoint(seat: Seat, token: TokenId): Point {
  const o = BASE_ORIGINS[seat]!;
  return { x: o.col + (token % 2 === 0 ? 2 : 4), y: o.row + (token < 2 ? 2 : 4) };
}

/** Finished tokens gather inside their own triangle of the centre square. */
export function homePoint(seat: Seat, token: TokenId): Point {
  const along = (token - 1.5) * 0.55;
  switch (seat) {
    case 0: return { x: 7.5 + along, y: 8.55 };
    case 1: return { x: 6.45, y: 7.5 + along };
    case 2: return { x: 7.5 + along, y: 6.45 };
    case 3: return { x: 8.55, y: 7.5 + along };
  }
}

/** Centre point, in cell units (0..15), of a token at the given progress. */
export function pointFor(seat: Seat, token: TokenId, steps: Steps): Point {
  if (steps === YARD) return yardPoint(seat, token);
  if (steps >= HOME) return homePoint(seat, token);
  const cell = steps >= FIRST_LANE_STEP
    ? HOME_LANES[seat]![steps - FIRST_LANE_STEP]!
    : TRACK[globalCell(seat, steps)!]!;
  return { x: cell.col + 0.5, y: cell.row + 0.5 };
}
