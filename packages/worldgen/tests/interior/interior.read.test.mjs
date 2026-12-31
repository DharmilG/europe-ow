import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRASBOURG_PORTAL_FIXTURE } from '../../src/interior/interior.fixture.mjs';
import { parsePortalFixture } from '../../src/interior/interior.read.mjs';

const fixture = () => structuredClone(STRASBOURG_PORTAL_FIXTURE);

test('summarizes the Strasbourg portal fixture', () => {
  const summary = parsePortalFixture(fixture());
  assert.equal(summary.interiorId, 'strasbourg:market-hall');
  assert.equal(summary.sectorCount, 2);
  assert.equal(summary.portalCount, 1);
  assert.equal(summary.audioZoneCount, 1);
  assert.equal(summary.graphConnected, true);
  assert.deepEqual(summary.sectors.map((s) => s.id), ['market-floor', 'back-room']);
  assert.equal(summary.sectors[0].tileRef, 'strasbourg:tile-manifest');
  assert.equal(summary.portals[0].id, 'door-market');
  assert.equal(summary.portals[0].doorState, 'animated');
  assert.deepEqual(summary.prefetch, { radiusMeters: 14, maxSectors: 8 });
  assert.equal(summary.audioZones[0].mufflingDb, 16);
});

test('reports a disconnected graph without rejecting the fixture', () => {
  const broken = fixture();
  broken.portals = [];
  const summary = parsePortalFixture(broken);
  assert.equal(summary.portalCount, 0);
  assert.equal(summary.graphConnected, false);
});

test('rejects invariant breaks loudly', () => {
  const badMagic = fixture();
  badMagic.magic = 'NOPE';
  assert.throws(() => parsePortalFixture(badMagic), /bad portal fixture magic/);

  const badRef = fixture();
  badRef.portals[0].toSector = 'nowhere';
  assert.throws(() => parsePortalFixture(badRef), /unknown sector/);

  const badNormal = fixture();
  badNormal.portals[0].plane.normal = [2, 0, 0];
  assert.throws(() => parsePortalFixture(badNormal), /not unit/);

  const duplicate = fixture();
  duplicate.sectors.push(structuredClone(duplicate.sectors[0]));
  assert.throws(() => parsePortalFixture(duplicate), /duplicate sector/);

  const badBounds = fixture();
  badBounds.sectors[0].bounds.min[0] = 99;
  assert.throws(() => parsePortalFixture(badBounds), /bounds min exceeds max/);

  const badPrefetch = fixture();
  badPrefetch.prefetch.radiusMeters = 0;
  assert.throws(() => parsePortalFixture(badPrefetch), /radiusMeters/);

  const badZone = fixture();
  badZone.audioZones[0].sectorIds = ['ghost'];
  assert.throws(() => parsePortalFixture(badZone), /unknown sector/);
});
