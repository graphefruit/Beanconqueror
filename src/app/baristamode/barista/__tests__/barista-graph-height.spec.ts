import {
  baristaGraphHeight,
  MIN_BARISTA_GRAPH_HEIGHT,
} from '../barista-graph-height';

describe('baristaGraphHeight', () => {
  it('fills the page below the top of the graph', () => {
    expect(baristaGraphHeight(800, 300)).toBe(415);
  });

  it('keeps a readable height on a small page', () => {
    expect(baristaGraphHeight(400, 300)).toBe(MIN_BARISTA_GRAPH_HEIGHT);
    expect(baristaGraphHeight(485, 300)).toBe(MIN_BARISTA_GRAPH_HEIGHT);
  });
});
