import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRASBOURG_PORTAL_FIXTURE } from '../../../packages/worldgen/src/interior/interior.fixture.mjs';
import { parsePortalFixture } from '../../../packages/worldgen/src/interior/interior.read.mjs';
import { createPortalPreviewState } from '../src/shell/portal.session.ts';
import { formatCameraPan, formatPortalStatusLine } from '../src/ui/readout.format.ts';

test('formatCameraPan renders integer target coordinates with zero defaults', () => {
  assert.equal(formatCameraPan(), 'target (0, 0)');
  assert.equal(formatCameraPan({ targetX: 4, targetY: -8 }), 'target (4, -8)');
  assert.equal(formatCameraPan({ targetX: 4.4, targetY: -7.6 }), 'target (4, -8)');
});

test('formatPortalStatusLine reports sector, muffling, and blocked transitions', () => {
  const summary = parsePortalFixture(structuredClone(STRASBOURG_PORTAL_FIXTURE));
  const state = createPortalPreviewState(summary);
  assert.equal(
    formatPortalStatusLine(summary, state),
    'frint strasbourg:market-hall · 2 sectors · 1 portal(s) · 1 audio zone(s) · sector market-floor · muffling 16dB (gain 0.1585) (traversal/audio pending)',
  );

  const blocked = { ...state, allowed: false, lastReason: 'closed' };
  assert.match(formatPortalStatusLine(summary, blocked), /blocked \(closed\)/);
});
