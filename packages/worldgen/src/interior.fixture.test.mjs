import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { STRASBOURG_PORTAL_FIXTURE } from './interior.fixture.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('portal fixture validates against frint.schema.json (ajv)', async () => {
  const schema = JSON.parse(await readFile(join(root, 'schemas', 'frint.schema.json'), 'utf8'));
  const ajv = new Ajv2020({ strict: false, logger: false });
  const validate = ajv.compile(schema);
  assert.ok(validate(STRASBOURG_PORTAL_FIXTURE), ajv.errorsText(validate.errors));
});

test('portal graph is connected with unit normals and sane prefetch', () => {
  const fixture = STRASBOURG_PORTAL_FIXTURE;
  const sectorIds = new Set(fixture.sectors.map((s) => s.id));
  for (const portal of fixture.portals) {
    assert.ok(sectorIds.has(portal.fromSector), `portal from ${portal.fromSector}`);
    assert.ok(sectorIds.has(portal.toSector), `portal to ${portal.toSector}`);
    const [nx, ny, nz] = portal.plane.normal;
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    assert.ok(Math.abs(length - 1) < 1e-6, `normal length ${length}`);
    assert.ok(portal.plane.halfExtent.every((v) => v > 0), 'halfExtent positive');
  }
  // BFS over portals (undirected) reaches every sector.
  const adjacency = new Map([...sectorIds].map((id) => [id, []]));
  for (const p of fixture.portals) {
    adjacency.get(p.fromSector).push(p.toSector);
    adjacency.get(p.toSector).push(p.fromSector);
  }
  const reached = new Set([fixture.sectors[0].id]);
  const queue = [fixture.sectors[0].id];
  while (queue.length) {
    for (const next of adjacency.get(queue.shift())) {
      if (!reached.has(next)) { reached.add(next); queue.push(next); }
    }
  }
  assert.equal(reached.size, sectorIds.size);
  assert.ok(fixture.prefetch.maxSectors >= fixture.sectors.length);
  assert.ok(fixture.audioZones.every((z) => z.sectorIds.every((id) => sectorIds.has(id))));
});
