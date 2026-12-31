import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRASBOURG_PORTAL_FIXTURE } from '../../../packages/worldgen/src/interior/interior.fixture.mjs';
import { parsePortalFixture } from '../../../packages/worldgen/src/interior/interior.read.mjs';
import {
  createPortalPreviewState,
  setPortalPreviewDoor,
  traversePortalPreview,
} from '../src/shell/portal.session.ts';
import {
  buyMarketItem,
  createMarketState,
  MARKET_STALL_ITEM,
} from '../src/ui/market.action.ts';
import {
  buildPreviewSaveDelta,
  validateSaveDeltaShape,
} from '../src/ui/snapshot.preview.ts';

test('browser validator accepts purchase, portal transition, and overdraft snapshots', () => {
  const summary = parsePortalFixture(structuredClone(STRASBOURG_PORTAL_FIXTURE));
  const moved = traversePortalPreview(summary, setPortalPreviewDoor(summary, createPortalPreviewState(summary), 'open'));
  const bought = buyMarketItem(createMarketState(2350, 'EUR'), MARKET_STALL_ITEM);
  const denied = buyMarketItem(createMarketState(100, 'EUR'), MARKET_STALL_ITEM);

  const boughtSnap = buildPreviewSaveDelta({
    packId: 'strasbourg-fix',
    deltaIndex: 1,
    interiorId: moved.interiorId,
    sectorId: moved.activeSectorId,
    balanceMinorUnits: bought.state.balanceMinorUnits,
    currency: bought.state.currency,
    transactions: bought.state.transactions,
  });
  assert.equal(validateSaveDeltaShape(boughtSnap).valid, true);
  assert.equal(denied.ok, false);

  const deniedSnap = buildPreviewSaveDelta({
    packId: 'strasbourg-fix',
    deltaIndex: 2,
    interiorId: moved.interiorId,
    sectorId: moved.activeSectorId,
    balanceMinorUnits: denied.state.balanceMinorUnits,
    currency: denied.state.currency,
    transactions: denied.state.transactions,
  });
  assert.equal(validateSaveDeltaShape(deniedSnap).valid, true);
  assert.equal(deniedSnap.wallet.balanceMinorUnits, 100);
});
