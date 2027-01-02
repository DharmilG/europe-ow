import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buyMarketItem,
  createMarketState,
  eatMarketItem,
  formatMarketPrompt,
  MARKET_STALL_ITEM,
  sellMarketItem,
  MARKET_STALLS,
  nearestMarketStall,
  interactWithStall,
} from '../src/ui/market.action.ts';
import { buildPreviewSaveDelta, validateSaveDeltaShape } from '../src/ui/snapshot.preview.ts';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const bundle = await build({ entryPoints: [fileURLToPath(new URL('../src/shell/stall.session.ts', import.meta.url))], bundle: true, format: 'esm', write: false });
const { createStallSession } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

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

test('nearest stall trades its own stock, price and sale rule without cross-item sales', () => {
  const [bretzel, bakery, wine] = MARKET_STALLS;
  for (const stall of MARKET_STALLS) assert.equal(nearestMarketStall(stall.x, stall.y), stall);
  assert.equal(nearestMarketStall(-42, -16), undefined);
  let state = createMarketState();
  state = interactWithStall(state, bakery, 'buy').state;
  assert.equal(state.balanceMinorUnits, 1900);
  assert.equal(interactWithStall(state, wine, 'sell').ok, false);
  assert.equal(interactWithStall(state, bretzel, 'consume').ok, false);
  assert.equal(interactWithStall(state, undefined, 'buy').state, state);
  const sale = interactWithStall(state, bakery, 'sell');
  assert.equal(sale.feedback, 'Sold Bread');
  assert.equal(sale.state.balanceMinorUnits, 2200);
  state = interactWithStall(sale.state, wine, 'buy').state;
  assert.match(formatMarketPrompt(state, wine.item), /Drink Wine/);
  const drink = interactWithStall(state, wine, 'consume');
  assert.equal(drink.feedback, 'Drank Wine');
  assert.equal(drink.state.inventoryCount, 0);
  const snapshot = buildPreviewSaveDelta({ packId: 'strasbourg-fix', balanceMinorUnits: drink.state.balanceMinorUnits, transactions: drink.state.transactions });
  assert.equal(validateSaveDeltaShape(snapshot).valid, true);
  assert.deepEqual(snapshot.wallet.transactions.map(tx => [tx.itemRef, tx.amountMinorUnits]), [['market:bread', -450], ['market:bread', 300], ['market:wine', -700]]);
});

test('stall session clears feedback on proximity change and advances only successful deltas', () => {
  const session = createStallSession(2350, 'EUR');
  assert.equal(session.trade('buy'), false);
  assert.equal(session.deltaIndex, 0);
  session.setActiveStall('stall-bakery');
  assert.equal(session.feedback, '');
  assert.equal(session.trade('buy'), true);
  assert.equal(session.feedback, 'Bought Bread');
  session.setActiveStall('stall-wine');
  assert.equal(session.feedback, '');
  assert.equal(session.trade('sell'), false);
  assert.equal(session.deltaIndex, 1);
  session.setActiveStall('stall-bakery');
  assert.equal(session.trade('sell'), true);
  assert.equal(session.deltaIndex, 2);
});

test('Broglie trade locations use the original item and wallet contract',async()=>{const {BROGLIE_STALLS}=await import('../src/ui/market.action.ts');for(const stall of BROGLIE_STALLS){assert.equal(nearestMarketStall(stall.x,stall.y,BROGLIE_STALLS).id,stall.id);const session=createStallSession(2350,'EUR',BROGLIE_STALLS);session.setActiveStall(stall.id);assert.ok(session.trade('buy'));assert.equal(session.market.balanceMinorUnits,2350-stall.item.priceMinorUnits);assert.ok(session.trade('consume'));}});
