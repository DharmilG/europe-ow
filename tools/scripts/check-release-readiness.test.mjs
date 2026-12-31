import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateReadiness } from './check-release-readiness.mjs';

test('reports missing em++ and placeholder assets as blockers without throwing', () => {
  const report = evaluateReadiness({
    emxxAvailable: false,
    placeholderAssets: ['retro-base.atlas.json', 'retro-base.lut.json'],
    schemaCount: 5,
    schemaErrors: [],
  });
  assert.equal(report.ready, false);
  assert.equal(report.blockers.length, 2);
  assert.match(report.blockers[0], /em\+\+/);
  assert.match(report.blockers[1], /2 placeholder/);
});

test('reports ready when toolchain is present, art approved, and schemas clean', () => {
  const report = evaluateReadiness({
    emxxAvailable: true,
    placeholderAssets: [],
    schemaCount: 5,
    schemaErrors: [],
  });
  assert.equal(report.ready, true);
  assert.deepEqual(report.blockers, []);
});
