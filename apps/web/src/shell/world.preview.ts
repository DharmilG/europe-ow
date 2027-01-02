import { MARKET_INTERIOR_HOOK, buildMarketWorldFrame } from '../../../../packages/worldgen/src/tile/tile.world.fixture.mjs';
import { STRASBOURG_PORTAL_FIXTURE } from '../../../../packages/worldgen/src/interior/interior.fixture.mjs';
import { parsePortalFixture } from '../../../../packages/worldgen/src/interior/interior.read.mjs';
import { stepPortalTraversal } from '../../../../packages/worldgen/src/interior/interior.traverse.mjs';
import type { PortalDoorState } from '../../../../packages/worldgen/src/interior/interior.traverse.mjs';

const summary = parsePortalFixture(STRASBOURG_PORTAL_FIXTURE);

// Opt-in, discrete preview clock. The interior hook resolves to the
// existing frint portal transition contract without moving the player.
export function createWorldPreview(minute = 480) {
  let frame = buildMarketWorldFrame(minute);
  return {
    step() { frame = buildMarketWorldFrame(frame.minute + 15); return frame; },
    snapshot(x: number, y: number, doorState?: PortalDoorState) {
      const hook = MARKET_INTERIOR_HOOK;
      const near = Math.hypot(x - hook.x, y - hook.y) <= hook.reachMeters;
      const transition = stepPortalTraversal(summary, {
        fromSectorId: hook.sectorId, portalId: hook.portalId, doorState,
      });
      return { ...frame, hook, near, transition };
    },
  };
}
