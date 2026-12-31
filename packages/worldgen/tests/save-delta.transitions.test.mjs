import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { STRASBOURG_PORTAL_FIXTURE } from '../src/interior/interior.fixture.mjs';
import { parsePortalFixture } from '../src/interior/interior.read.mjs';
import {
  createPortalPreviewState,
  setPortalPreviewDoor,
  traversePortalPreview,
} from '../../../apps/web/src/shell/portal.session.ts';
import {
  buyMarketItem,
  createMarketState,
  MARKET_STALL_ITEM,
} from '../../../apps/web/src/ui/market.action.ts';
import { buildPreviewSaveDelta } from '../../../apps/web/src/ui/snapshot.preview.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('save-delta validates after purchase, portal traversal, and rejected overdraft', async () => {
  const schema = JSON.parse(await readFile(join(root, 'schemas', 'save-delta.schema.json'), 'utf8'));
  const ajv = new Ajv2020({ strict: false, logger: false });
  const validate = ajv.compile(schema);

  const portalSummary = parsePortalFixture(structuredClone(STRASBOURG_PORTAL_FIXTURE));
  let portalState = createPortalPreviewState(portalSummary);
  portalState = setPortalPreviewDoor(portalSummary, portalState, 'open');
  portalState = traversePortalPreview(portalSummary, portalState);
  assert.equal(portalState.activeSectorId, 'back-room');

  const purchase = buyMarketItem(createMarketState(2350, 'EUR'), MARKET_STALL_ITEM);
  assert.equal(purchase.ok, true);
  const afterPurchase = buildPreviewSaveDelta({
    packId: 'strasbourg-fix',
    deltaIndex: 1,
    interiorId: portalState.interiorId,
    sectorId: portalState.activeSectorId,
    balanceMinorUnits: purchase.state.balanceMinorUnits,
    currency: purchase.state.currency,
    transactions: purchase.state.transactions,
  });
  assert.ok(validate(afterPurchase), ajv.errorsText(validate.errors));
  assert.equal(afterPurchase.wallet.balanceMinorUnits, 2000);
  assert.equal(afterPurchase.player.sectorId, 'back-room');

  const overdraft = buyMarketItem(createMarketState(200, 'EUR'), MARKET_STALL_ITEM);
  assert.equal(overdraft.ok, false);
  assert.equal(overdraft.state.lastReason, 'insufficient-funds');
  const afterOverdraft = buildPreviewSaveDelta({
    packId: 'strasbourg-fix',
    deltaIndex: 2,
    interiorId: portalState.interiorId,
    sectorId: portalState.activeSectorId,
    balanceMinorUnits: overdraft.state.balanceMinorUnits,
    currency: overdraft.state.currency,
    transactions: overdraft.state.transactions,
  });
  assert.ok(validate(afterOverdraft), ajv.errorsText(validate.errors));
  assert.equal(afterOverdraft.wallet.balanceMinorUnits, 200);
  assert.equal(afterOverdraft.wallet.transactions, undefined);
});
