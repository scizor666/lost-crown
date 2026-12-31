// ============================================================
// layout.ts - Responsive layout maths for Lost Crown
// ============================================================
// The game is drawn in "logical" units. Their extent (W x H) follows the shape
// of the screen, and `k` converts them to physical pixels so that everything
// stays crisp on high-density displays.

export type LayoutMode = 'portrait' | 'compact' | 'regular';

export interface View {
  mode: LayoutMode;
  W: number;
  H: number;
  /** Physical pixels per logical unit */
  k: number;
  /** Canvas size in physical pixels */
  pxW: number;
  pxH: number;
  dpr: number;
}

const MIN_ASPECT = 0.42;
const MAX_ASPECT = 2.4;
/** Below this height (CSS px) a landscape screen is a phone on its side */
const COMPACT_HEIGHT = 500;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function computeView(cssW: number, cssH: number, devicePixelRatio: number): View {
  const dpr = clamp(devicePixelRatio || 1, 1, 3);
  const availW = Math.max(1, cssW);
  const availH = Math.max(1, cssH);
  const aspect = clamp(availW / availH, MIN_ASPECT, MAX_ASPECT);
  // On extreme shapes, use the largest centred area with a sane aspect ratio
  const w = Math.min(availW, availH * aspect);
  const h = Math.min(availH, availW / aspect);

  let mode: LayoutMode;
  let W: number;
  if (aspect < 0.9) {
    mode = 'portrait';
    W = Math.max(480, 640 * aspect);
  } else if (h < COMPACT_HEIGHT && aspect >= 1.4) {
    mode = 'compact';
    W = 420 * aspect;
  } else {
    mode = 'regular';
    W = Math.max(800, 600 * aspect);
  }

  const pxW = Math.round(w * dpr);
  const pxH = Math.round(h * dpr);
  const k = pxW / W;
  return { mode, W, H: pxH / k, k, pxW, pxH, dpr };
}

export interface RoomLayout {
  barH: number;
  /** Bottom edge of the room; below it is the control panel (portrait only) */
  roomBottom: number;
  floorH: number;
  northDoorH: number;
  sideDoor: { y: number; w: number; h: number };
  card: { w: number; h: number; y: number; xs: number[] };
  chars: { h: number; bottom: number };
  pad: { x: number; y: number; r: number; offset: number };
  map: { x: number; y: number; size: number };
  messageY: number;
}

export function roomLayout({ mode, W, H }: View): RoomLayout {
  const cardXs = (w: number, side: number) => {
    const step = w + clamp((W - side * 2 - w * 3) / 4, 8, 90);
    return [W / 2 - step, W / 2, W / 2 + step];
  };

  if (mode === 'portrait') {
    const barH = 58;
    const panelH = 196;
    const roomBottom = H - panelH;
    const northDoorH = 60;
    const cardH = 100;
    const free = roomBottom - barH - northDoorH - cardH - 34;
    const charH = Math.min(260, free);
    const cardTop = barH + northDoorH + 14 + (free - charH) * 0.4;
    const bottom = roomBottom - 8;
    return {
      barH, roomBottom, floorH: 80, northDoorH,
      sideDoor: { y: bottom - charH / 2, w: 44, h: 110 },
      card: { w: 132, h: cardH, y: cardTop + cardH / 2, xs: cardXs(132, 0) },
      chars: { h: charH, bottom },
      pad: { x: W * 0.27, y: H - panelH / 2, r: 30, offset: 60 },
      map: { x: W * 0.75 - 78, y: H - panelH / 2 - 78, size: 156 },
      messageY: cardTop + cardH + 50,
    };
  }

  if (mode === 'compact') {
    return {
      barH: 44, roomBottom: H, floorH: 80, northDoorH: 50,
      sideDoor: { y: 142, w: 44, h: 96 },
      card: { w: 116, h: 88, y: 148, xs: cardXs(116, 56) },
      chars: { h: 206, bottom: H - 6 },
      pad: { x: 100, y: H - 98, r: 30, offset: 60 },
      map: { x: W - 156, y: H - 156, size: 146 },
      messageY: 236,
    };
  }

  return {
    barH: 58, roomBottom: H, floorH: 110, northDoorH: 60,
    sideDoor: { y: H / 2, w: 60, h: 104 },
    card: { w: 124, h: 92, y: H - 292, xs: cardXs(124, 70) },
    chars: { h: 216, bottom: H - 40 },
    pad: { x: 104, y: H - 104, r: 30, offset: 60 },
    map: { x: W - 148, y: 66, size: 138 },
    messageY: H - 390,
  };
}

export interface ScreenLayout {
  title: { y: number; size: number };
  crown: { y: number; h: number };
  body: { y: number; size: number; width: number };
  hint: { y: number; size: number };
  chars: { y: number; mayH: number; didiH: number; mayX: number; didiX: number };
  button: { y: number; w: number; h: number };
}

/** Shared by the title and win screens */
export function screenLayout({ mode, W, H }: View): ScreenLayout {
  if (mode === 'portrait') {
    return {
      title: { y: H * 0.09, size: 46 },
      crown: { y: H * 0.2, h: H * 0.13 },
      body: { y: H * 0.36, size: 19, width: W - 60 },
      hint: { y: H * 0.51, size: 17 },
      chars: { y: H * 0.7, mayH: H * 0.27, didiH: H * 0.22, mayX: W * 0.3, didiX: W * 0.74 },
      button: { y: H - 62, w: 260, h: 68 },
    };
  }
  if (mode === 'compact') {
    return {
      title: { y: 38, size: 38 },
      crown: { y: 96, h: 70 },
      body: { y: 192, size: 16, width: Math.min(460, W - 380) },
      hint: { y: 292, size: 15 },
      chars: { y: H - 125, mayH: 205, didiH: 170, mayX: 100, didiX: W - 90 },
      button: { y: H - 48, w: 220, h: 60 },
    };
  }
  const oy = (H - 600) / 2;
  const inset = Math.max(0, (W - 1000) / 2);
  return {
    title: { y: 75 + oy, size: 56 },
    crown: { y: 168 + oy, h: 120 },
    body: { y: 285 + oy, size: 18, width: 480 },
    hint: { y: 385 + oy, size: 15 },
    chars: { y: 410 + oy, mayH: 240, didiH: 190, mayX: 125 + inset, didiX: W - 110 - inset },
    button: { y: 487 + oy, w: 240, h: 60 },
  };
}
