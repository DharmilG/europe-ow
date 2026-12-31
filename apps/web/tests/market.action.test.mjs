import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buyMarketItem,
  createMarketState,
  MARKET_STALL_ITEM,
} from '../src/ui/market.action.ts';

test('buyMarketItem debits integer minor units and records purchase transaction', () => {
  const initial = createMarketState(2350, 'EUR');
  const step = buyMarketItem(initial, MARKET_STALL_ITEM);
  assert.equal(step.ok, true);
  assert.equal(step.state.balanceMinorUnits, 2000);
  assert.equal(step.state.lastReason, 'purchase');
  assert.deepEqual(step.state.transactions, [
    { amountMinorUnits: -350, reason: 'purchase', itemRef: 'market:bretzel' },
  ]);
  assert.equal(initial.balanceMinorUnits, 2350);
});

test('buyMarketItem rejects insufficient balance without clamping negative', () => {
  const low = createMarketState(200, 'EUR');
  const step = buyMarketItem(low, MARKET_STALL_ITEM);
  assert.equal(step.ok, false);
  assert.equal(step.state.balanceMinorUnits, 200);
  assert.equal(step.state.lastReason, 'insufficient-funds');
  assert.deepEqual(step.state.transactions, []);
});
