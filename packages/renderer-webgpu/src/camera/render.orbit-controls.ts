// Guarded orbit input for HTMLCanvasElement: redraws happen only in
// response to drag/wheel/reset, coalesced to at most one per animation
// frame — no free-running RAF loop.
import {
  normalizeOrbit,
  orbitForViewMode,
  orbitFromDrag,
  orbitFromWheel,
  panOrbitRelative,
  panOrbitTarget,
  resetOrbit,
  resolveCameraKeyAction,
  toggleCameraViewMode,
} from './render.camera.js';
import type { CameraOrbit, CameraViewMode } from './render.camera.js';

export interface OrbitControlsHandle {
  getOrbit(): CameraOrbit;
  getViewMode(): CameraViewMode;
  toggleViewMode(): CameraViewMode;
  pan(deltaX: number, deltaY: number): void;
  reset(): void;
  destroy(): void;
  readonly redrawCount: number;
}

export function attachBuildingOrbitControls(
  canvas: HTMLCanvasElement,
  redraw: (orbit: CameraOrbit, viewMode: CameraViewMode) => void | { targetX: number; targetY: number },
  options: {
    initialOrbit?: Partial<CameraOrbit> | null;
    initialViewMode?: CameraViewMode;
    canYawWithTradeKeys?: () => boolean;
  } = {},
): OrbitControlsHandle {
  let viewMode: CameraViewMode = options.initialViewMode ?? 'overview';
  let current = normalizeOrbit(options.initialOrbit ?? (options.initialViewMode ? orbitForViewMode(viewMode) : null));
  const initial = { ...current };
  let displayed = { ...current };
  let settling = 0;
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
      const fraction = settling > 0 ? 1 / settling : 1;
      displayed = { ...current, azimuthDeg: displayed.azimuthDeg + (current.azimuthDeg - displayed.azimuthDeg) * fraction };
      if (viewMode === 'pov') displayed.pitchDeg = (previousPitch + ((current.pitchDeg ?? 4) - previousPitch) * fraction);
      previousPitch = displayed.pitchDeg ?? 4;
      const resolved = redraw({ ...displayed }, viewMode);
      if (resolved) current = { ...current, ...resolved };
      if (settling > 0) settling--;
      if (settling > 0) schedule();
    };
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(run);
    } else {
      run();
    }
  };
  let previousPitch = current.pitchDeg ?? 4;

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
    current = orbitFromDrag(current, dx, dy, viewMode);
    if (viewMode === 'pov') settling = 4;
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
    current = viewMode === 'pov' ? { ...initial } : resetOrbit();
    settling = 0;
    schedule();
  };

  const onDoubleClick = () => reset();

  const toggleViewMode = (): CameraViewMode => {
    if (destroyed) return viewMode;
    viewMode = toggleCameraViewMode(viewMode);
    current = orbitForViewMode(viewMode, current);
    settling = 0;
    schedule();
    return viewMode;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (destroyed) return;
    const tradeYaw = viewMode === 'pov' && (options.canYawWithTradeKeys?.() ?? true);
    const key = tradeYaw && /^[qe]$/i.test(event.key) ? (event.key.toLowerCase() === 'q' ? 'j' : 'l') : event.key;
    const action = resolveCameraKeyAction(key, event.target as { tagName?: string; isContentEditable?: boolean } | null);
    if (!action) return;
    event.preventDefault();
    if (action.type === 'reset') reset();
    else if (action.type === 'toggle-camera') toggleViewMode();
    else if (action.type === 'yaw') {
      current = normalizeOrbit({ ...current, azimuthDeg: current.azimuthDeg + action.deltaDeg });
      if (viewMode === 'pov') settling = 4;
      schedule();
    } else panRelative(action.right, action.forward);
  };

  const keyTarget: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> =
    typeof window !== 'undefined' ? window : canvas;

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', onDoubleClick);
  keyTarget.addEventListener('keydown', onKeyDown as EventListener);

  return {
    getOrbit: () => ({ ...current }),
    getViewMode: () => viewMode,
    toggleViewMode,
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
      keyTarget.removeEventListener('keydown', onKeyDown as EventListener);
    },
    get redrawCount() {
      return redrawCount;
    },
  };
}
