// Step 3 type foundation for apps/web.
// Mirrors the save-delta schema contract (schemas/save-delta.schema.json):
// HUD = minimap + currency only, both toggleable, default true when absent.
// No runtime code lives here yet; the shell entrypoint lands with the
// bundler wiring (see "Toolchain" in apps/web/README.md).

/** HUD visibility toggles — exactly the two permitted HUD surfaces. */
export interface HudToggles {
  /** Minimap widget visibility. Default: true. */
  minimap?: boolean;
  /** Currency widget visibility. Default: true. */
  currency?: boolean;
}

/** Wallet view-model rendered by the currency widget (minor units). */
export interface WalletView {
  balanceMinorUnits: number;
  /** ISO 4217 code; EUR is the default. */
  currency: string;
}
