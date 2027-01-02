import { BROGLIE_TRADES } from '../../../../packages/worldgen/src/tile/tile.broglie.fixture.mjs';
import { MARKET_STALL_CENTERS } from '../../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

export interface MarketTransaction {
  amountMinorUnits: number;
  reason: 'purchase' | 'sale' | 'wage' | 'cheat';
  itemRef: string;
}

export interface MarketItem {
  itemRef: string;
  label: string;
  priceMinorUnits: number;
  sellPriceMinorUnits?: number;
  consumeVerb?: 'Eat' | 'Drink';
}

export interface MarketState {
  balanceMinorUnits: number;
  currency: string;
  inventoryCount: number;
  inventory: Record<string, number>;
  transactions: MarketTransaction[];
  lastReason: string;
}

export const MARKET_STALL_ITEM: Readonly<MarketItem> = Object.freeze({
  itemRef: 'market:bretzel',
  label: 'Bretzel',
  priceMinorUnits: 350,
});

export const MARKET_STALLS = [
  { id: 'stall-bretzel', label: 'Bretzel Stall', ...MARKET_STALL_CENTERS[0], item: MARKET_STALL_ITEM },
  { id: 'stall-bakery', label: 'Bakery Booth', ...MARKET_STALL_CENTERS[1], item: { itemRef: 'market:bread', label: 'Bread', priceMinorUnits: 450, sellPriceMinorUnits: 300 } },
  { id: 'stall-wine', label: 'Wine Stall', ...MARKET_STALL_CENTERS[2], item: { itemRef: 'market:wine', label: 'Wine', priceMinorUnits: 700, sellPriceMinorUnits: 490, consumeVerb: 'Drink' as const } },
] as const;

export type MarketStall = typeof MARKET_STALLS[number];
export const BROGLIE_STALLS: readonly MarketStall[] = MARKET_STALLS.map((stall,i)=>({...stall,x:BROGLIE_TRADES[i].x,y:BROGLIE_TRADES[i].y}));

export function nearestMarketStall(x: number, y: number, stalls:readonly MarketStall[]=MARKET_STALLS): MarketStall | undefined {
  let nearest: MarketStall | undefined;
  let distance = 4;
  for (const stall of stalls) {
    const d = Math.hypot(x - stall.x, y - stall.y);
    if (d <= distance && (!nearest || d < distance)) {
      nearest = stall;
      distance = d;
    }
  }
  return nearest;
}

export function createMarketState(
  balanceMinorUnits = 2350,
  currency = 'EUR',
): MarketState {
  return {
    balanceMinorUnits,
    currency,
    inventoryCount: 0,
    inventory: {},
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
      inventory: { ...state.inventory, [item.itemRef]: (state.inventory[item.itemRef] ?? 0) + 1 },
      transactions: [...state.transactions, tx],
      lastReason: 'purchase',
    },
  };
}

export function eatMarketItem(state: MarketState, item: MarketItem = MARKET_STALL_ITEM): { ok: boolean; state: MarketState } {
  if ((state.inventory[item.itemRef] ?? 0) < 1) {
    return { ok: false, state: { ...state, lastReason: 'none-held' } };
  }
  return {
    ok: true,
    state: {
      ...state,
      inventoryCount: state.inventoryCount - 1,
      inventory: { ...state.inventory, [item.itemRef]: state.inventory[item.itemRef] - 1 },
      lastReason: `${item.consumeVerb === 'Drink' ? 'drank' : 'ate'}-${item.label.toLowerCase()}`,
    },
  };
}

export function sellMarketItem(
  state: MarketState,
  item: MarketItem = MARKET_STALL_ITEM,
): { ok: boolean; state: MarketState } {
  if ((state.inventory[item.itemRef] ?? 0) < 1) {
    return { ok: false, state: { ...state, lastReason: 'none-held' } };
  }
  const credit = item.sellPriceMinorUnits ?? Math.round(item.priceMinorUnits * 0.7);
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
      inventory: { ...state.inventory, [item.itemRef]: state.inventory[item.itemRef] - 1 },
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
  const count = state.inventory[item.itemRef] ?? 0;
  if (count > 0) {
    const sellPrice = `${((item.sellPriceMinorUnits ?? Math.round(item.priceMinorUnits * 0.7)) / 100).toFixed(2)} ${state.currency}`;
    return `[F] ${item.consumeVerb ?? 'Eat'} ${item.label} (${count}) · [Q] Sell (${sellPrice})`;
  }
  const price = `${(item.priceMinorUnits / 100).toFixed(2)} ${state.currency}`;
  if (state.balanceMinorUnits >= item.priceMinorUnits) {
    return `[E] Buy ${item.label} (${price})`;
  }
  return `Insufficient funds (${price})`;
}

export function interactWithStall(state: MarketState, stall: MarketStall | undefined, action: 'buy' | 'consume' | 'sell') {
  if (!stall) return { ok: false, state, feedback: 'Approach a stall' };
  const item = stall.item;
  const result = action === 'buy' ? buyMarketItem(state, item) : action === 'consume' ? eatMarketItem(state, item) : sellMarketItem(state, item);
  const feedback = result.ok ? `${action === 'buy' ? 'Bought' : action === 'sell' ? 'Sold' : ('consumeVerb' in item && item.consumeVerb === 'Drink' ? 'Drank' : 'Ate')} ${item.label}` : result.state.lastReason === 'insufficient-funds' ? 'Insufficient funds' : `No ${item.label} held`;
  return { ...result, feedback };
}
