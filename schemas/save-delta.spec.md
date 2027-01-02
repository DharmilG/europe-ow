# save-delta spec — incremental save

Deltas between full saves, persisted via OPFS by `packages/engine-core`
(`stream.stream.cpp`). The TS side (`apps/web`, `wallet.store.ts`,
`settings.store.ts`) reads/writes only through the WASM ABI.

**Sign-off (audit pass):** money is integer minor units + an ISO 4217 code
(default `"EUR"`); `reason` is a closed enum.

## Field semantics

- **player** — floating-origin local `position` in the current origin epoch
  (re-based on load if the epoch advanced — see `frtile.spec.md`);
  `interiorId`/`sectorId` are `null` outdoors and must reference existing
  `.frint` ids when set (CI cross-check).
- **wallet** — `balanceMinorUnits` integer ≥ 0 (cents for EUR); 3-letter
  ISO 4217 `currency`, default `"EUR"`. One currency per save; the HUD
  currency widget renders `balanceMinorUnits / 100` with the code. Negative
  balances are unrepresentable — debit beyond balance is rejected by the
  sim, never clamped. `transactions` is append-only: `purchase`, `sale`,
  `wage`, `cheat`; `itemRef` is required for `purchase`/`sale`.
- **ownedItems** — `itemRef` → quantity; duplicate `itemRef` entries fail
  lint (fold instead).
- **hudToggles** — exactly `minimap` and `currency`, both boolean,
  `additionalProperties: false`. Settings UI toggles these; nothing else may
  appear on the HUD (rules.md §4). Defaults when absent: both `true`.
- **unlockedPacks** — `.frpak` pack ids the save may stream; ids must exist
  in the installed pack set at load time, else the delta is refused (no
  partial load).
- **worldClock** — `day` ≥ 0 + `secondsOfDay` [0..86400] + `timeScale` > 0
  (1.0 = real time; typical retro play uses 60.0). `secondsOfDay == 86400`
  is normalized to `day+1, 0` by the sim before persisting.

## Example

```json
{
  "version": 1,
  "baseSaveId": "save-2026-12-26-a",
  "deltaIndex": 3,
  "player": { "position": [12.5, 0, -44.25], "interiorId": null, "sectorId": null },
  "wallet": {
    "balanceMinorUnits": 2350,
    "currency": "EUR",
    "transactions": [
      { "amountMinorUnits": -450, "reason": "purchase", "itemRef": "market:basket" },
      { "amountMinorUnits": 1200, "reason": "wage" }
    ]
  },
  "ownedItems": [{ "itemRef": "market:basket", "quantity": 1 }],
  "hudToggles": { "minimap": true, "currency": true },
  "unlockedPacks": ["strasbourg-base"],
  "worldClock": { "day": 2, "secondsOfDay": 43200, "timeScale": 60 }
}
```

## Rules & edge cases

- `baseSaveId` + `deltaIndex` chain deltas onto a full save; replay order is
  ascending `deltaIndex`, gaps fail load. A chain longer than the compaction
  threshold is collapsed into a new full save by the C++ side.
- Deltas are applied in order, last-writer-wins per field.
- Offline-first: OPFS is the primary store; IndexedDB mirror is optional.
- `hudToggles` missing a key is valid (default `true`); extra keys are not.

Optional `doorStates` maps stable door IDs to `open` or `closed` for deterministic preview snapshots. Older deltas may omit it.
