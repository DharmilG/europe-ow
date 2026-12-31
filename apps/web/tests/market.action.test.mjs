import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buyMarketItem,
  createMarketState,
  eatMarketItem,
  formatMarketPrompt,
  MARKET_STALL_ITEM,
} from '../src/ui/market.action.ts';

test('buyMarketItem debits integer minor units and records purchase transaction', () => {
  const initial = createMarketState(2350, 'EUR');
  assert.equal(formatMarketPrompt(initial), '[E] Buy Bretzel (3.50 EUR)');
  const step = buyMarketItem(initial, MARKET_STALL_ITEM);
  assert.equal(step.ok, true);
  assert.equal(step.state.balanceMinorUnits, 2000);
  assert.equal(step.state.inventoryCount, 1);
  assert.equal(step.state.lastReason, 'purchase');
  assert.equal(formatMarketPrompt(step.state), '[F] Eat Bretzel (1)');
  assert.deepEqual(step.state.transactions, [
    { amountMinorUnits: -350, reason: 'purchase', itemRef: 'market:bretzel' },
  ]);
  assert.equal(initial.balanceMinorUnits, 2350);
  assert.equal(initial.inventoryCount, 0);

  const eaten = eatMarketItem(step.state);
  assert.equal(eaten.ok, true);
  assert.equal(eaten.state.inventoryCount, 0);
  assert.equal(eaten.state.lastReason, 'ate-bretzel');
  assert.equal(formatMarketPrompt(eaten.state), '[E] Buy Bretzel (3.50 EUR)');

  const emptyEat = eatMarketItem(eaten.state);
  assert.equal(emptyEat.ok, false);
  assert.equal(emptyEat.state.lastReason, 'none-held');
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
