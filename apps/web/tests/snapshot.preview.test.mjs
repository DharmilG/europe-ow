import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPreviewSaveDelta,
  formatSnapshotReadout,
  validateSaveDeltaShape,
} from '../src/ui/snapshot.preview.ts';

test('builds and validates a minimal save-delta preview snapshot', () => {
  const snapshot = buildPreviewSaveDelta({
    packId: 'strasbourg-fix',
    deltaIndex: 2,
    interiorId: 'strasbourg:market-hall',
    sectorId: 'market-floor',
  });
  const result = validateSaveDeltaShape(snapshot);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(
    formatSnapshotReadout(snapshot, result),
    'snapshot valid · pack strasbourg-fix · sector market-floor · delta #2',
  );
});

test('rejects extra hudToggles keys and invalid wallet reason enums', () => {
  const bad = buildPreviewSaveDelta({ packId: 'multi-tile-test' });
  const mutated = {
    ...bad,
    hudToggles: { ...bad.hudToggles, extra: true },
    wallet: {
      ...bad.wallet,
      transactions: [{ amountMinorUnits: -100, reason: 'refund' }],
    },
  };
  const result = validateSaveDeltaShape(mutated);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('extra')));
  assert.ok(result.errors.some((e) => e.includes('reason')));
  assert.match(formatSnapshotReadout(bad, result), /^snapshot invalid/);
});
