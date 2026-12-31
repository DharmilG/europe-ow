import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveViewMode } from '../src/shell/view.mode.ts';

test('resolveViewMode defaults to game and enables debug via query param', () => {
  assert.equal(resolveViewMode(''), 'game');
  assert.equal(resolveViewMode('?debug=0'), 'game');
  assert.equal(resolveViewMode('?view=game'), 'game');
  assert.equal(resolveViewMode('?debug=1'), 'debug');
  assert.equal(resolveViewMode('?view=debug'), 'debug');
  assert.equal(resolveViewMode('?preview=snapshot&debug=1'), 'debug');
});
