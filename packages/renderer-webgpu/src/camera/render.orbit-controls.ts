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
  redraw: (orbit: CameraOrbit, viewMode: CameraViewMode, dt: number, jumpPressed: boolean, sprintIntent: boolean) => void | { targetX: number; targetY: number; continueAnimation?: boolean },
  options: {
    initialOrbit?: Partial<CameraOrbit> | null;
    initialViewMode?: CameraViewMode;
    canYawWithTradeKeys?: () => boolean;
    onClearInput?: () => void;
    onReset?: () => void;
    onDoorToggle?: () => void;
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
  const held = new Map<string, { right: number; forward: number }>();
  const sprintKeys = new Set<string>();
  let rightVelocity = 0;
  let forwardVelocity = 0;
  let lastFrame: number | undefined;
  let jumpPressed = false;
  const actionKeys = new Set<string>();
  const clearMovement = () => {
    const wasMoving = held.size > 0 || rightVelocity !== 0 || forwardVelocity !== 0;
    held.clear();
    sprintKeys.clear();
    actionKeys.clear();
    jumpPressed = false;
    options.onClearInput?.();
    rightVelocity = forwardVelocity = 0;
    lastFrame = undefined;
    if (wasMoving) schedule();
  };

  if (canvas.style) canvas.style.touchAction = 'none';
  if (canvas.tabIndex < 0) canvas.tabIndex = 0;

  const schedule = () => {
    if (destroyed || pending) return;
    pending = true;
    const run = (timestamp = 0) => {
      pending = false;
      if (destroyed) return;
      redrawCount++;
      const dt = lastFrame === undefined ? 1 / 60 : Math.max(0, Math.min(0.05, (timestamp - lastFrame) / 1000));
      lastFrame = timestamp;
      let right = 0, forward = 0;
      for (const action of held.values()) {
        right += action.right;
        forward += action.forward;
      }
      right = Math.sign(right);
      forward = Math.sign(forward);
      const magnitude = Math.hypot(right, forward);
      const speed = sprintKeys.size ? 8 : 5;
      const targetRight = magnitude ? speed * right / magnitude : 0;
      const targetForward = magnitude ? speed * forward / magnitude : 0;
      const blend = 1 - Math.exp(-dt * (magnitude ? 12 : 30));
      rightVelocity += (targetRight - rightVelocity) * blend;
      forwardVelocity += (targetForward - forwardVelocity) * blend;
      if (!magnitude && Math.hypot(rightVelocity, forwardVelocity) < 0.025) rightVelocity = forwardVelocity = 0;
      if (rightVelocity || forwardVelocity) current = panOrbitRelative(current, rightVelocity * dt, forwardVelocity * dt);
      const fraction = settling > 0 ? 1 / settling : 1;
      displayed = { ...current, azimuthDeg: displayed.azimuthDeg + (current.azimuthDeg - displayed.azimuthDeg) * fraction };
      if (viewMode === 'pov') displayed.pitchDeg = (previousPitch + ((current.pitchDeg ?? 4) - previousPitch) * fraction);
      previousPitch = displayed.pitchDeg ?? 4;
      const requestedJump = jumpPressed;
      jumpPressed = false;
      const resolved = redraw({ ...displayed }, viewMode, dt, requestedJump, sprintKeys.size > 0 && magnitude > 0);
      if (resolved) current = { ...current, targetX: resolved.targetX, targetY: resolved.targetY };
      if (settling > 0) settling--;
      if (typeof requestAnimationFrame === 'function' && (settling > 0 || held.size > 0 || rightVelocity || forwardVelocity || resolved?.continueAnimation)) schedule();
      else lastFrame = undefined;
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

  const reset = () => {
    if (destroyed) return;
    clearMovement();
    options.onReset?.();
    current = options.initialOrbit ? orbitForViewMode(viewMode, initial) : viewMode === 'pov' ? { ...initial } : resetOrbit();
    displayed = { ...current };
    previousPitch = current.pitchDeg ?? 4;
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
    if (event.repeat && (action.type !== 'pan' || !held.has(event.key.toLowerCase()))) return;
    if (action.type === 'sprint') {
      sprintKeys.add(event.code || event.key);
      if (held.size) schedule();
    } else if (action.type === 'jump' || action.type === 'door') {
      if (actionKeys.has(action.type)) return;
      actionKeys.add(action.type);
      if (action.type === 'jump') { jumpPressed = true; schedule(); }
      else options.onDoorToggle?.();
    } else if (action.type === 'reset') reset();
    else if (action.type === 'toggle-camera') toggleViewMode();
    else if (action.type === 'yaw') {
      current = normalizeOrbit({ ...current, azimuthDeg: current.azimuthDeg + action.deltaDeg });
      if (viewMode === 'pov') settling = 4;
      schedule();
    } else {
      held.set(event.key.toLowerCase(), action);
      schedule();
    }
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === 'Shift') sprintKeys.delete(event.code || event.key);
    if (event.key === ' ' || event.key === 'Spacebar') actionKeys.delete('jump');
    if (event.key.toLowerCase() === 'g') actionKeys.delete('door');
    if (held.delete(event.key.toLowerCase())) schedule();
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
  keyTarget.addEventListener('keyup', onKeyUp as EventListener);
  keyTarget.addEventListener('blur', clearMovement);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', clearMovement);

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
      keyTarget.removeEventListener('keyup', onKeyUp as EventListener);
      keyTarget.removeEventListener('blur', clearMovement);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', clearMovement);
    },
    get redrawCount() {
      return redrawCount;
    },
  };
}
