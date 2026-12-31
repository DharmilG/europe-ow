import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buyMarketItem,
  createMarketState,
  eatMarketItem,
  formatMarketPrompt,
  MARKET_STALL_ITEM,
  sellMarketItem,
} from '../src/ui/market.action.ts';

test('buyMarketItem debits integer minor units and records purchase transaction', () => {
  const initial = createMarketState(2350, 'EUR');
  assert.equal(formatMarketPrompt(initial), '[E] Buy Bretzel (3.50 EUR)');
  assert.equal(formatMarketPrompt(initial, MARKET_STALL_ITEM, { nearStall: false }), '');
  const step = buyMarketItem(initial, MARKET_STALL_ITEM);
  assert.equal(step.ok, true);
  assert.equal(step.state.balanceMinorUnits, 2000);
  assert.equal(step.state.inventoryCount, 1);
  assert.equal(step.state.lastReason, 'purchase');
  assert.equal(formatMarketPrompt(step.state), '[F] Eat Bretzel (1) · [Q] Sell (2.45 EUR)');
  assert.deepEqual(step.state.transactions, [
    { amountMinorUnits: -350, reason: 'purchase', itemRef: 'market:bretzel' },
  ]);
  assert.equal(initial.balanceMinorUnits, 2350);
  assert.equal(initial.inventoryCount, 0);

  const sold = sellMarketItem(step.state, MARKET_STALL_ITEM);
  assert.equal(sold.ok, true);
  assert.equal(sold.state.inventoryCount, 0);
  assert.equal(sold.state.balanceMinorUnits, 2245);
  assert.equal(sold.state.lastReason, 'sale');
  assert.equal(sold.state.transactions.at(-1).reason, 'sale');

  const eaten = eatMarketItem(step.state);
  assert.equal(eaten.ok, true);
  assert.equal(eaten.state.inventoryCount, 0);
  assert.equal(eaten.state.lastReason, 'ate-bretzel');
  assert.equal(formatMarketPrompt(eaten.state), '[E] Buy Bretzel (3.50 EUR)');

  const emptyEat = eatMarketItem(eaten.state);
  assert.equal(emptyEat.ok, false);
  assert.equal(emptyEat.state.lastReason, 'none-held');

  const emptySell = sellMarketItem(eaten.state);
  assert.equal(emptySell.ok, false);
  assert.equal(emptySell.state.lastReason, 'none-held');
});

test('buyMarketItem rejects insufficient balance without clamping negative', () => {
  const low = createMarketState(200, 'EUR');
  assert.equal(formatMarketPrompt(low), 'Insufficient funds (3.50 EUR)');
  const step = buyMarketItem(low, MARKET_STALL_ITEM);
  assert.equal(step.ok, false);
  assert.equal(step.state.balanceMinorUnits, 200);
  assert.equal(step.state.lastReason, 'insufficient-funds');
  assert.deepEqual(step.state.transactions, []);
});
