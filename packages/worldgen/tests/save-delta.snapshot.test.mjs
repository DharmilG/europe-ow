import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { STRASBOURG_PORTAL_FIXTURE } from '../src/interior/interior.fixture.mjs';
import { parsePortalFixture } from '../src/interior/interior.read.mjs';
import { evaluatePortalState, stepPortalTraversal } from '../src/interior/interior.traverse.mjs';
import { buildSyntheticMultiTilePack } from '../src/tile/tile.multi.fixture.mjs';
import { stepPackSession } from '../src/pack/pack.session.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function rangeAwareServer(bytes) {
  return async (_url, init) => {
    const match = /^bytes=(\d+)-(\d+)$/.exec(init.headers.Range);
    const start = Number(match[1]);
    const end = Number(match[2]);
    const body = Uint8Array.from(bytes.subarray(start, end + 1));
    return {
      status: 206,
      headers: {
        get: (name) => (name.toLowerCase() === 'content-range' ? `bytes ${start}-${end}/${bytes.length}` : null),
      },
      arrayBuffer: async () => body.buffer,
    };
  };
}

test('minimal session/portal/budget snapshot conforms to save-delta.schema.json', async () => {
  const schema = JSON.parse(await readFile(join(root, 'schemas', 'save-delta.schema.json'), 'utf8'));
  const ajv = new Ajv2020({ strict: false, logger: false });
  const validate = ajv.compile(schema);

  const { pack, summary } = buildSyntheticMultiTilePack({ tileCount: 2 });
  const step = await stepPackSession({
    url: 'https://example.invalid/multi-tile-test.frpak',
    summary,
    requestedChunkIds: ['multi-tile:tile-0'],
    budgetOptions: { maxResidentChunks: 2 },
    fetchImpl: rangeAwareServer(pack.binary),
  });

  const portal = parsePortalFixture(structuredClone(STRASBOURG_PORTAL_FIXTURE));
  const initialPortal = evaluatePortalState(portal);
  const traversal = stepPortalTraversal(portal, {
    fromSectorId: initialPortal.activeSectorId,
    portalId: portal.portals[0].id,
    doorState: 'open',
  });
  assert.equal(traversal.allowed, true);

  const snapshot = {
    version: 1,
    baseSaveId: 'save-stage-19',
    deltaIndex: step.state.seq,
    player: {
      position: [0, 0, 0],
      interiorId: portal.interiorId,
      sectorId: traversal.toSectorId,
    },
    wallet: { balanceMinorUnits: 2350, currency: 'EUR' },
    hudToggles: { minimap: true, currency: true },
    unlockedPacks: [step.budget.packId],
    worldClock: { day: 0, secondsOfDay: 43200, timeScale: 60 },
  };
  assert.ok(validate(snapshot), ajv.errorsText(validate.errors));

  const badHud = structuredClone(snapshot);
  badHud.hudToggles.extra = true;
  assert.equal(validate(badHud), false);

  const badReason = structuredClone(snapshot);
  badReason.wallet.transactions = [{ amountMinorUnits: 100, reason: 'refund' }];
  assert.equal(validate(badReason), false);
});
