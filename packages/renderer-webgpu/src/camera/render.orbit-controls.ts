// Guarded orbit input for HTMLCanvasElement: redraws happen only in
// response to drag/wheel/reset, coalesced to at most one per animation
// frame — no free-running RAF loop.
import {
  DEFAULT_PAN_STEP,
  normalizeOrbit,
  orbitFromDrag,
  orbitFromWheel,
  panOrbitRelative,
  panOrbitTarget,
  resetOrbit,
} from './render.camera.js';
import type { CameraOrbit } from './render.camera.js';

export interface OrbitControlsHandle {
  getOrbit(): CameraOrbit;
  pan(deltaX: number, deltaY: number): void;
  reset(): void;
  destroy(): void;
  readonly redrawCount: number;
}

export function attachBuildingOrbitControls(
  canvas: HTMLCanvasElement,
  redraw: (orbit: CameraOrbit) => void,
  options: { initialOrbit?: Partial<CameraOrbit> | null } = {},
): OrbitControlsHandle {
  let current = normalizeOrbit(options.initialOrbit ?? null);
  let destroyed = false;
  let pending = false;
  let rafId = 0;
  let redrawCount = 0;
  let activePointer: number | null = null;
  let lastX = 0;
  let lastY = 0;

  if (canvas.style) canvas.style.touchAction = 'none';
  if (canvas.tabIndex < 0) canvas.tabIndex = 0;

  const schedule = () => {
    if (destroyed || pending) return;
    pending = true;
    const run = () => {
      pending = false;
      if (destroyed) return;
      redrawCount++;
      redraw({ ...current });
    };
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(run);
    } else {
      run();
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    if (destroyed || activePointer !== null) return;
    activePointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    try {
      canvas.setPointerCapture?.(event.pointerId);
    } catch {
      // Capture is a nicety; drags still track within the canvas.
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (destroyed || activePointer !== event.pointerId) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    if (dx === 0 && dy === 0) return;
    current = orbitFromDrag(current, dx, dy);
    schedule();
  };

  const endDrag = (event: PointerEvent) => {
    if (activePointer !== event.pointerId) return;
    activePointer = null;
    try {
      canvas.releasePointerCapture?.(event.pointerId);
    } catch {
      // Already released.
    }
  };

  const onWheel = (event: WheelEvent) => {
    if (destroyed) return;
    event.preventDefault();
    current = orbitFromWheel(current, event.deltaY);
    schedule();
  };

  const pan = (deltaX: number, deltaY: number) => {
    if (destroyed) return;
    current = panOrbitTarget(current, deltaX, deltaY);
    schedule();
  };

  const panRelative = (rightStep: number, forwardStep: number) => {
    if (destroyed) return;
    current = panOrbitRelative(current, rightStep, forwardStep);
    schedule();
  };

  const reset = () => {
    if (destroyed) return;
    current = resetOrbit();
    schedule();
  };

  const onDoubleClick = () => reset();

  const onKeyDown = (event: KeyboardEvent) => {
    if (destroyed) return;
    if (event.key === 'r' || event.key === 'R' || event.key === '0') {
      event.preventDefault();
      reset();
    } else if (event.key === 'w' || event.key === 'W' || event.key === 'ArrowUp') {
      event.preventDefault();
      panRelative(0, DEFAULT_PAN_STEP);
    } else if (event.key === 's' || event.key === 'S' || event.key === 'ArrowDown') {
      event.preventDefault();
      panRelative(0, -DEFAULT_PAN_STEP);
    } else if (event.key === 'a' || event.key === 'A' || event.key === 'ArrowLeft') {
      event.preventDefault();
      panRelative(-DEFAULT_PAN_STEP, 0);
    } else if (event.key === 'd' || event.key === 'D' || event.key === 'ArrowRight') {
      event.preventDefault();
      panRelative(DEFAULT_PAN_STEP, 0);
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', onDoubleClick);
  canvas.addEventListener('keydown', onKeyDown);

  return {
    getOrbit: () => ({ ...current }),
    pan,
    reset,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      if (typeof cancelAnimationFrame === 'function' && rafId !== 0) {
        cancelAnimationFrame(rafId);
      }
      pending = false;
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endDrag);
      canvas.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDoubleClick);
      canvas.removeEventListener('keydown', onKeyDown);
    },
    get redrawCount() {
      return redrawCount;
    },
  };
}
