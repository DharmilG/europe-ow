export type SliceViewMode = 'game' | 'debug';

export function resolveViewMode(search = ''): SliceViewMode {
  const params = new URLSearchParams(search);
  if (params.get('debug') === '1' || params.get('view') === 'debug') {
    return 'debug';
  }
  return 'game';
}
