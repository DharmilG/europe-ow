export interface MarketTransaction {
  amountMinorUnits: number;
  reason: 'purchase' | 'sale' | 'wage' | 'cheat';
  itemRef: string;
}

export interface MarketItem {
  itemRef: string;
  label: string;
  priceMinorUnits: number;
}

export interface MarketState {
  balanceMinorUnits: number;
  currency: string;
  inventoryCount: number;
  transactions: MarketTransaction[];
  lastReason: string;
}

export const MARKET_STALL_ITEM: Readonly<MarketItem> = Object.freeze({
  itemRef: 'market:bretzel',
  label: 'Bretzel',
  priceMinorUnits: 350,
});

export function createMarketState(
  balanceMinorUnits = 2350,
  currency = 'EUR',
): MarketState {
  return {
    balanceMinorUnits,
    currency,
    inventoryCount: 0,
    transactions: [],
    lastReason: 'none',
  };
}

export function buyMarketItem(
  state: MarketState,
  item: MarketItem = MARKET_STALL_ITEM,
): { ok: boolean; state: MarketState } {
  if (!Number.isInteger(item.priceMinorUnits) || item.priceMinorUnits < 0) {
    return { ok: false, state: { ...state, lastReason: 'invalid-price' } };
  }
  // Debit beyond balance is rejected, never clamped (save-delta spec).
  if (state.balanceMinorUnits < item.priceMinorUnits) {
    return { ok: false, state: { ...state, lastReason: 'insufficient-funds' } };
  }
  const tx: MarketTransaction = {
    amountMinorUnits: -item.priceMinorUnits,
    reason: 'purchase',
    itemRef: item.itemRef,
  };
  return {
    ok: true,
    state: {
      balanceMinorUnits: state.balanceMinorUnits - item.priceMinorUnits,
      currency: state.currency,
      inventoryCount: state.inventoryCount + 1,
      transactions: [...state.transactions, tx],
      lastReason: 'purchase',
    },
  };
}

export function eatMarketItem(state: MarketState): { ok: boolean; state: MarketState } {
  if (state.inventoryCount < 1) {
    return { ok: false, state: { ...state, lastReason: 'none-held' } };
  }
  return {
    ok: true,
    state: {
      ...state,
      inventoryCount: state.inventoryCount - 1,
      lastReason: 'ate-bretzel',
    },
  };
}

export function sellMarketItem(
  state: MarketState,
  item: MarketItem = MARKET_STALL_ITEM,
): { ok: boolean; state: MarketState } {
  if (state.inventoryCount < 1) {
    return { ok: false, state: { ...state, lastReason: 'none-held' } };
  }
  const credit = Math.round(item.priceMinorUnits * 0.7);
  const tx: MarketTransaction = {
    amountMinorUnits: credit,
    reason: 'sale',
    itemRef: item.itemRef,
  };
  return {
    ok: true,
    state: {
      balanceMinorUnits: state.balanceMinorUnits + credit,
      currency: state.currency,
      inventoryCount: state.inventoryCount - 1,
      transactions: [...state.transactions, tx],
      lastReason: 'sale',
    },
  };
}

export function formatMarketPrompt(
  state: MarketState,
  item: MarketItem = MARKET_STALL_ITEM,
  options: { nearStall?: boolean } = {},
): string {
  if (options.nearStall === false) return '';
  if (state.inventoryCount > 0) {
    const sellPrice = `${(Math.round(item.priceMinorUnits * 0.7) / 100).toFixed(2)} ${state.currency}`;
    return `[F] Eat ${item.label} (${state.inventoryCount}) · [Q] Sell (${sellPrice})`;
  }
  const price = `${(item.priceMinorUnits / 100).toFixed(2)} ${state.currency}`;
  if (state.balanceMinorUnits >= item.priceMinorUnits) {
    return `[E] Buy ${item.label} (${price})`;
  }
  return `Insufficient funds (${price})`;
}
