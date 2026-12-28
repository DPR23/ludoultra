import { describe, expect, it } from 'vitest';
import {
  BASE_ORIGINS, FIRST_LANE_STEP, GRID, HOME, HOME_LANES, LAST_LANE_STEP, LAST_TRACK_STEP, SEATS, SEAT_COLORS, STAR_CELLS, START_CELLS,
  START_OFFSETS, TOKEN_IDS, TRACK, TRACK_LENGTH, YARD, globalCell, isStarCell, isStartCell, pointFor, yardPoint,
} from '../src';
import type { Cell } from '../src';

const key = ({ col, row }: Cell): string => `${col},${row}`;
const gap = (a: Cell, b: Cell) => ({ dx: Math.abs(a.col - b.col), dy: Math.abs(a.row - b.row) });
const areEdgeNeighbours = (a: Cell, b: Cell): boolean => { const { dx, dy } = gap(a, b); return dx + dy === 1; };
const isCentre = ({ col, row }: Cell): boolean => col >= 6 && col <= 8 && row >= 6 && row <= 8;

describe('board geometry', () => {
  it('has 52 unique track cells inside the grid and outside the bases and the centre', () => {
    expect(TRACK).toHaveLength(TRACK_LENGTH);
    expect(new Set(TRACK.map(key)).size).toBe(TRACK_LENGTH);
    for (const cell of TRACK) {
      expect(cell.col >= 0 && cell.col < GRID && cell.row >= 0 && cell.row < GRID).toBe(true);
      expect(isCentre(cell)).toBe(false);
      expect(BASE_ORIGINS.some((o) => cell.col >= o.col && cell.col < o.col + 6 && cell.row >= o.row && cell.row < o.row + 6)).toBe(false);
    }
  });

  it('walks between touching cells, cutting diagonally only at the four inner corners', () => {
    const diagonals = TRACK.flatMap((cell, i) => {
      const next = TRACK[(i + 1) % TRACK_LENGTH]!;
      if (areEdgeNeighbours(cell, next)) return [];
      expect(gap(cell, next)).toEqual({ dx: 1, dy: 1 });
      return [i];
    });
    expect(diagonals).toEqual([4, 17, 30, 43]);
  });

  it('puts the starts 13 apart and the stars 8 squares after them', () => {
    expect(START_CELLS).toEqual([...START_OFFSETS]);
    expect(STAR_CELLS).toEqual(START_CELLS.map((s) => s + 8));
    expect(START_CELLS.every(isStartCell)).toBe(true);
    expect(STAR_CELLS.every(isStarCell)).toBe(true);
    expect(START_CELLS.some(isStarCell) || STAR_CELLS.some(isStartCell)).toBe(false);
  });

  it.each(SEATS)('seat %i: the track leads into its own lane and the lane into the centre', (seat) => {
    const lane = HOME_LANES[seat]!;
    expect(lane).toHaveLength(LAST_LANE_STEP - FIRST_LANE_STEP + 1);
    const lastTrackCell = TRACK[globalCell(seat, LAST_TRACK_STEP)!]!;
    const route = [lastTrackCell, ...lane];
    for (let i = 1; i < route.length; i++) expect(areEdgeNeighbours(route[i - 1]!, route[i]!)).toBe(true);
    const last = lane.at(-1)!;
    expect([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => isCentre({ col: last.col + dx!, row: last.row + dy! }))).toBe(true);
  });

  it('keeps the four lanes apart from each other and from the track', () => {
    const cells = [...TRACK, ...HOME_LANES.flat()].map(key);
    expect(new Set(cells).size).toBe(TRACK_LENGTH + 20);
  });

  it.each(SEATS)('seat %i: visits 51 different track squares from its start', (seat) => {
    const visited = Array.from({ length: LAST_TRACK_STEP + 1 }, (_, step) => globalCell(seat, step));
    expect(visited[0]).toBe(START_OFFSETS[seat]);
    expect(new Set(visited).size).toBe(51);
  });

  it('has no global square for the yard, the lane or home', () => {
    for (const steps of [YARD, FIRST_LANE_STEP, LAST_LANE_STEP, HOME]) expect(globalCell(2, steps)).toBeNull();
  });

  it('draws every token inside the board, and yard tokens inside their own base', () => {
    for (const seat of SEATS) {
      for (const token of TOKEN_IDS) {
        for (let steps = YARD; steps <= HOME; steps++) {
          const { x, y } = pointFor(seat, token, steps);
          expect(x > 0 && x < GRID && y > 0 && y < GRID).toBe(true);
        }
        const { x, y } = yardPoint(seat, token);
        const base = BASE_ORIGINS[seat]!;
        expect(x > base.col && x < base.col + 6 && y > base.row && y < base.row + 6).toBe(true);
      }
    }
    expect(new Set(SEAT_COLORS).size).toBe(4);
  });
});
