// Step 4 minimal apps/web entrypoint.
// Vanilla TS only — no React, no framework, nothing per-frame here.
// This file intentionally does NOT reference slices/strasbourg-market/
// index.html (gate closed); it boots against any host page that provides
// an element with id="app" when the slice gate is eventually lifted.
import type { HudToggles, WalletView } from './shell.types.js';

/** Resolve optional toggles to concrete HUD visibility (default: on). */
export function resolveHudToggles(partial: HudToggles = {}): Required<HudToggles> {
  return {
    minimap: partial.minimap ?? true,
    currency: partial.currency ?? true,
  };
}

/** Render integer minor units as "12.34 EUR" (save-delta wallet contract). */
export function formatCurrency(view: WalletView): string {
  return `${(view.balanceMinorUnits / 100).toFixed(2)} ${view.currency}`;
}

/**
 * Boot the shell chrome against a host element: records HUD visibility on
 * dataset attributes and, when a wallet is supplied, mounts the single
 * currency widget. No loop, no listeners — Step 5+ adds input/streaming.
 */
export function bootShell(
  root: HTMLElement,
  options: { hud?: HudToggles; wallet?: WalletView } = {},
): Required<HudToggles> {
  const hud = resolveHudToggles(options.hud);
  root.dataset.hudMinimap = String(hud.minimap);
  root.dataset.hudCurrency = String(hud.currency);
  if (hud.currency && options.wallet) {
    const widget = document.createElement('output');
    widget.className = 'currency-widget';
    widget.textContent = formatCurrency(options.wallet);
    root.appendChild(widget);
  }
  return hud;
}

// Auto-boot only in a real browser host page (never under node --test).
if (typeof document !== 'undefined') {
  const host = document.getElementById('app');
  if (host) bootShell(host);
}
