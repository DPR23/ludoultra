import type { Color } from '@ludo/engine';
import type { BoardThemeId } from '@ludo/shared';

export interface SeatPaint { a: string; b: string; c: string; line: string }
export interface BoardTheme {
  frame: { a: string; b: string; c: string; edge: string; inlay: string; stud: string };
  /** The bed the cells sit in. */
  groove: string;
  field: string;
  cell: { a: string; b: string; lip: string; shine: string };
  star: { fill: string; line: string; cellA: string; cellB: string; lip: string };
  yard: { a: string; b: string; lip: string; socket: string; socketShade: string };
  medal: { a: string; b: string; line: string };
  seats: Record<Color, SeatPaint>;
  texture: 'none' | 'grain' | 'powder' | 'stitch' | 'inlay';
  /** CSS variables for the room around the board and the panels standing in it. */
  room: Record<`--${string}`, string>;
}

const SEATS: Record<Color, SeatPaint> = {
  red: { a: '#FF7A66', b: '#E5322D', c: '#A3161B', line: '#7C0E12' },
  green: { a: '#5BD070', b: '#1FA548', c: '#0C6B32', line: '#084D24' },
  yellow: { a: '#FFDF70', b: '#FFC21A', c: '#C98800', line: '#8F5E00' },
  blue: { a: '#6BA3FF', b: '#2468E8', c: '#123F9E', line: '#0B2C75' },
};
const DARK_SEATS: Record<Color, SeatPaint> = {
  red: { a: '#F0564A', b: '#BE2420', c: '#7A0F13', line: '#4B070A' },
  green: { a: '#36B45A', b: '#15823A', c: '#084D24', line: '#043016' },
  yellow: { a: '#FFCF45', b: '#DB9C0A', c: '#8F5E00', line: '#5E3D00' },
  blue: { a: '#4B8BFA', b: '#1C54C4', c: '#0B2C75', line: '#061A4A' },
};
const WOOD_SEATS: Record<Color, SeatPaint> = {
  red: { a: '#E8705A', b: '#C6382E', c: '#8A1C1A', line: '#5E1010' },
  green: { a: '#6FB56B', b: '#2F8745', c: '#1B5A2D', line: '#103D1D' },
  yellow: { a: '#F7D070', b: '#E5AA2B', c: '#A87212', line: '#6E4805' },
  blue: { a: '#6E9BD8', b: '#2F62B5', c: '#1C3F7E', line: '#112957' },
};

export const BOARD_THEME_SPECS: Record<BoardThemeId, BoardTheme> = {
  classic: {
    frame: { a: '#1C8EA3', b: '#0D5A6A', c: '#073B47', edge: '#032831', inlay: '#FFC53D', stud: '#FFDB7A' },
    groove: '#CDAE76', field: '#F1DDB6',
    cell: { a: '#FFFDF7', b: '#FFF3DC', lip: '#DDC38F', shine: '#FFFFFF' },
    star: { fill: '#FFC53D', line: '#B86700', cellA: '#FFF0C2', cellB: '#FFE29A', lip: '#CF9F3A' },
    yard: { a: '#F3DFB8', b: '#FFF8E9', lip: '#FFFFFF', socket: '#FFFDF7', socketShade: '#C9A870' },
    medal: { a: '#FFF0B3', b: '#FFAE0D', line: '#9A5200' }, seats: SEATS, texture: 'inlay',
    room: {
      '--room-glow': '#1A8296', '--room-mid': '#0A4A58', '--room-edge': '#042832', '--room-ink': '#FFFBF2', '--room-ink-soft': '#F6E4C3', '--room-ornament': '#FFDB7A', '--room-ornament-opacity': '.055',
      '--tray-a': '#11687A', '--tray-b': '#0B4E5D', '--tray-edge': '#04303B',
    },
  },
  walnut: {
    frame: { a: '#9A6236', b: '#6E4020', c: '#4A2810', edge: '#2C1607', inlay: '#E9C27A', stud: '#F2D594' },
    groove: '#8A5B30', field: '#A87443',
    cell: { a: '#F7DEB4', b: '#EBC58C', lip: '#B98649', shine: '#FFF1D2' },
    star: { fill: '#7A4520', line: '#4A2810', cellA: '#F0C987', cellB: '#DDA85C', lip: '#97642C' },
    yard: { a: '#C08D55', b: '#E2B77D', lip: '#F7DEB4', socket: '#F4D7A6', socketShade: '#8A5B30' },
    medal: { a: '#F7DEB4', b: '#C98D45', line: '#4A2810' }, seats: WOOD_SEATS, texture: 'grain',
    room: {
      '--room-glow': '#8C5A38', '--room-mid': '#4B2C1A', '--room-edge': '#22120A', '--room-ink': '#FFF6E6', '--room-ink-soft': '#F3DDB8', '--room-ornament': '#F2C67A', '--room-ornament-opacity': '.055',
      '--tray-a': '#7D4E2C', '--tray-b': '#5B3519', '--tray-edge': '#2E180A',
    },
  },
  mint: {
    frame: { a: '#FFFFFF', b: '#EAF7F0', c: '#C3E4D4', edge: '#7FB9A0', inlay: '#35B58A', stud: '#8FE0C0' },
    groove: '#A9D8C4', field: '#D8F1E6',
    cell: { a: '#FFFFFF', b: '#F6FCF9', lip: '#C3E1D5', shine: '#FFFFFF' },
    star: { fill: '#35B58A', line: '#12694C', cellA: '#DDF6EA', cellB: '#BDEBD6', lip: '#84C7AC' },
    yard: { a: '#D8EFE5', b: '#FFFFFF', lip: '#FFFFFF', socket: '#FFFFFF', socketShade: '#9CCDB9' },
    medal: { a: '#EFFFF8', b: '#6FD3AE', line: '#12694C' }, seats: SEATS, texture: 'none',
    room: {
      '--room-glow': '#F1FFF9', '--room-mid': '#B5E8D3', '--room-edge': '#7CCBAE', '--room-ink': '#0A3B2C', '--room-ink-soft': '#15503D', '--room-ornament': '#12805C', '--room-ornament-opacity': '.12',
      '--tray-a': '#2A9A78', '--tray-b': '#17765A', '--tray-edge': '#0B4D3A',
    },
  },
  midnight: {
    frame: { a: '#2E4A55', b: '#152B34', c: '#0A1A20', edge: '#020A0D', inlay: '#5FD0DC', stud: '#A8F0F5' },
    groove: '#061318', field: '#0C2028',
    cell: { a: '#27454F', b: '#1D3741', lip: '#0B1D24', shine: '#4A6F7B' },
    star: { fill: '#FFC53D', line: '#FFE9A3', cellA: '#36555F', cellB: '#27454F', lip: '#0B1D24' },
    yard: { a: '#0A1B21', b: '#17303A', lip: '#3C5D69', socket: '#223F4A', socketShade: '#050F13' },
    medal: { a: '#A8F0F5', b: '#2C9AA8', line: '#062A30' }, seats: DARK_SEATS, texture: 'none',
    room: {
      '--room-glow': '#1B4350', '--room-mid': '#0A1E25', '--room-edge': '#020A0D', '--room-ink': '#EAF9FA', '--room-ink-soft': '#BFDDE1', '--room-ornament': '#5FD0DC', '--room-ornament-opacity': '.06',
      '--tray-a': '#24414C', '--tray-b': '#152C35', '--tray-edge': '#060F13',
    },
  },
  holi: {
    frame: { a: '#FF7FA8', b: '#E23A73', c: '#A81C4F', edge: '#6B0C31', inlay: '#FFE27A', stud: '#FFF0B3' },
    groove: '#F2C7D2', field: '#FFE9EC',
    cell: { a: '#FFFFFF', b: '#FFF8F8', lip: '#EBC4CE', shine: '#FFFFFF' },
    star: { fill: '#E23A73', line: '#8E1240', cellA: '#FFE27A', cellB: '#FFC94D', lip: '#D88F1A' },
    yard: { a: '#FFE3E8', b: '#FFFFFF', lip: '#FFFFFF', socket: '#FFFFFF', socketShade: '#E3AEBC' },
    medal: { a: '#FFF0B3', b: '#FF9A3D', line: '#8E1240' }, seats: SEATS, texture: 'powder',
    room: {
      '--room-glow': '#FFB454', '--room-mid': '#D93F5E', '--room-edge': '#7A1240', '--room-ink': '#FFFFFF', '--room-ink-soft': '#FFF0DC', '--room-ornament': '#FFFFFF', '--room-ornament-opacity': '.1',
      '--tray-a': '#C62F5E', '--tray-b': '#981C48', '--tray-edge': '#5C0A29',
    },
  },
  royal: {
    frame: { a: '#B23A48', b: '#7A1220', c: '#4B0711', edge: '#2A0308', inlay: '#F2C14E', stud: '#FFE59A' },
    groove: '#C99A3B', field: '#8C1C2B',
    cell: { a: '#FFFAEE', b: '#FBEBCB', lip: '#CFA654', shine: '#FFFFFF' },
    star: { fill: '#8C1C2B', line: '#4B0711', cellA: '#FFDF8E', cellB: '#F2C14E', lip: '#A87212' },
    yard: { a: '#F2DDAE', b: '#FFF8E6', lip: '#FFE59A', socket: '#FFFAEE', socketShade: '#BF9340' },
    medal: { a: '#FFF0B3', b: '#E5AA2B', line: '#5E1010' }, seats: SEATS, texture: 'stitch',
    room: {
      '--room-glow': '#A62A3B', '--room-mid': '#5C0D1A', '--room-edge': '#260308', '--room-ink': '#FFF6E0', '--room-ink-soft': '#F7DFAE', '--room-ornament': '#F2C14E', '--room-ornament-opacity': '.1',
      '--tray-a': '#8C1C2B', '--tray-b': '#630E1B', '--tray-edge': '#30040B',
    },
  },
};
