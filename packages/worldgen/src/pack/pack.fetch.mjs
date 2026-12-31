import { planChunkRanges, rangeHeaderValue } from './pack.plan.mjs';
import { extractChunkPayload } from './pack.read.mjs';

function fail(message) {
  throw new Error(message);
}

function chunkIndex(summary) {
  const byId = new Map();
  for (const chunk of summary?.chunks ?? []) {
    if (typeof chunk?.id !== 'string' || chunk.id === '') fail('summary chunk id missing');
    if (byId.has(chunk.id)) fail(`duplicate chunk id in pack summary: ${chunk.id}`);
    byId.set(chunk.id, chunk);
  }
  return byId;
}

// Decodes each planned chunk from its per-range window; buffers must match
// the planned range lengths exactly (no partial-window guessing).
export function slicePlannedChunks(summary, plan, rangeBytes) {
  if (!Array.isArray(plan?.ranges) || !Array.isArray(rangeBytes)) {
    fail('slicePlannedChunks needs a plan and a rangeBytes array');
  }
  if (rangeBytes.length !== plan.ranges.length) {
    fail(`rangeBytes count ${rangeBytes.length} != plan ranges ${plan.ranges.length}`);
  }
  const byId = chunkIndex(summary);
  const chunks = new Map();
  plan.ranges.forEach((range, i) => {
    const buffer = rangeBytes[i];
    if (!(buffer instanceof Uint8Array)) fail(`range ${i}: bytes must be a Uint8Array`);
    if (buffer.length !== range.end - range.start) {
      fail(`range ${i}: ${buffer.length} bytes, expected ${range.end - range.start}`);
    }
    for (const id of range.chunkIds) {
      const chunk = byId.get(id);
      if (!chunk) fail(`unknown chunk id in plan: ${id}`);
      const view = {
        offset: chunk.offset - range.start,
        sizeCompressed: chunk.sizeCompressed,
        sizeRaw: chunk.sizeRaw,
        codec: chunk.codec,
      };
      chunks.set(id, extractChunkPayload(buffer, view));
    }
  });
  return chunks;
}

function validateContentRange(response, range, header, byteLength) {
  const raw = response.headers?.get?.('content-range');
  if (typeof raw !== 'string' || raw === '') {
    fail(`HTTP 206 response missing Content-Range for ${header}`);
  }
  const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(raw.trim());
  if (!match) fail(`HTTP 206 response has invalid Content-Range ${JSON.stringify(raw)} for ${header}`);
  const [, start, end, total] = match;
  if (Number(start) !== range.start || Number(end) !== range.end - 1) {
    fail(`HTTP 206 Content-Range ${raw} does not match requested ${header}`);
  }
  if (total !== '*' && Number(total) !== byteLength) {
    fail(`HTTP 206 Content-Range total ${total} != pack byteLength ${byteLength}`);
  }
}

// Fetches planned ranges sequentially. A 200 reply (server ignored Range)
// is accepted only when the body is exactly the whole pack, then sliced
// locally; the full body is cached so later ranges do not refetch it.
export async function fetchPlannedChunks({ url, summary, chunkIds, options, fetchImpl = fetch }) {
  if (typeof url !== 'string' || url === '') fail('fetchPlannedChunks: url must be a non-empty string');
  if (typeof fetchImpl !== 'function') fail('fetchPlannedChunks: fetchImpl must be a function');
  const plan = planChunkRanges(summary, chunkIds, options);

  const rangeBytes = [];
  const requests = [];
  let fullPack = null;
  for (const range of plan.ranges) {
    if (fullPack) {
      rangeBytes.push(fullPack.subarray(range.start, range.end));
      continue;
    }
    const header = rangeHeaderValue(range);
    const response = await fetchImpl(url, { headers: { Range: header } });
    requests.push({ start: range.start, end: range.end, header, status: response.status });
    if (response.status === 206) {
      validateContentRange(response, range, header, summary.byteLength);
      const body = new Uint8Array(await response.arrayBuffer());
      if (body.length !== range.end - range.start) {
        fail(`range ${header}: body ${body.length} bytes, expected ${range.end - range.start}`);
      }
      rangeBytes.push(body);
    } else if (response.status === 200) {
      const body = new Uint8Array(await response.arrayBuffer());
      if (body.length !== summary.byteLength) {
        fail(`HTTP 200 full-pack body ${body.length} bytes, expected byteLength ${summary.byteLength} (${header})`);
      }
      fullPack = body;
      rangeBytes.push(body.subarray(range.start, range.end));
    } else {
      fail(`HTTP ${response.status} fetching ${header} from ${url}`);
    }
  }

  return { plan, chunks: slicePlannedChunks(summary, plan, rangeBytes), requests };
}
