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
      transactions: [...state.transactions, tx],
      lastReason: 'purchase',
    },
  };
}
