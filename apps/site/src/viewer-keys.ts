// The viewer's keyboard: arrows orbit, Shift + arrows pan, + and − zoom, so everything a mouse does
// to the camera works without one. OrbitControls' own keys pan on a plain arrow, which moves the
// asset out of view instead of turning it.

/** One key press as a camera move: radians to orbit, pixels to pan, a zoom factor (1 = none). */
export type Move =
  | { readonly kind: 'orbit' | 'pan'; readonly x: number; readonly y: number }
  | { readonly kind: 'zoom'; readonly by: number };

const ORBIT = Math.PI / 24;
const PAN = 24;
const ZOOM = 1.12;
const ARROWS: Readonly<Record<string, readonly [x: number, y: number]>> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

interface Key {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

/** What a key does, or null when it is not the viewer's (Tab, page keys, browser shortcuts). */
export function moveFor(e: Key): Move | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === '+' || e.key === '=') return { kind: 'zoom', by: ZOOM };
  if (e.key === '-' || e.key === '_') return { kind: 'zoom', by: 1 / ZOOM };
  const arrow = ARROWS[e.key];
  if (!arrow) return null;
  const step = e.shiftKey ? PAN : ORBIT;
  return { kind: e.shiftKey ? 'pan' : 'orbit', x: arrow[0] * step, y: arrow[1] * step };
}

/** The camera controls a move drives (OrbitControls fits). */
export interface Steer {
  autoRotate: boolean;
  readonly enabled: boolean;
  rotateLeft(angle: number): void;
  rotateUp(angle: number): void;
  pan(x: number, y: number): void;
  dollyIn(scale: number): void;
}

export function steer(controls: Steer, move: Move): void {
  controls.autoRotate = false;
  // `dollyIn` scales the camera's distance: below 1 is closer.
  if (move.kind === 'zoom') controls.dollyIn(1 / move.by);
  else if (move.kind === 'pan') controls.pan(move.x, move.y);
  else {
    controls.rotateLeft(move.x);
    controls.rotateUp(move.y);
  }
}

/** Make the canvas a focusable widget of its own: a screen reader then passes the arrows through. */
export function listenToKeys(canvas: HTMLElement, controls: Steer): void {
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-roledescription', '3D view');
  canvas.addEventListener('keydown', (e) => {
    const move = controls.enabled ? moveFor(e) : null;
    if (!move) return;
    e.preventDefault();
    steer(controls, move);
  });
}

/** Name what the canvas shows, and the keys that move it while the visitor holds the camera. */
export function nameView(canvas: HTMLElement, view: string, steerable: boolean): void {
  const keys = '. Arrow keys orbit, Shift and arrows pan, plus and minus zoom';
  canvas.setAttribute('aria-label', steerable ? view + keys : view);
}
