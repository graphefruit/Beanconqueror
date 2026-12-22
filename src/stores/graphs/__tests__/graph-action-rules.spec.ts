import { GRAPH_ACTION } from '../../../enums/graph/graphAction';
import { graphCardBar, graphMenu } from '../graph-action-rules';

const roles = (groups: { role: GRAPH_ACTION }[][]) =>
  groups.map((group) => group.map((entry) => entry.role));

describe('graphCardBar', () => {
  it('edits a current curve and restores an archived one', () => {
    expect(graphCardBar({ finished: false }).map((e) => e.role)).toEqual([
      GRAPH_ACTION.EDIT,
    ]);
    expect(graphCardBar({ finished: true }).map((e) => e.role)).toEqual([
      GRAPH_ACTION.UNARCHIVE,
    ]);
  });
});

describe('graphMenu', () => {
  it('edits and shares first, archives and deletes last', () => {
    expect(roles(graphMenu({ finished: false }))).toEqual([
      [GRAPH_ACTION.EDIT, GRAPH_ACTION.SHARE],
      [GRAPH_ACTION.ARCHIVE, GRAPH_ACTION.DELETE],
    ]);
  });

  it('restores an archived curve instead of archiving it', () => {
    expect(roles(graphMenu({ finished: true }))[1]).toEqual([
      GRAPH_ACTION.UNARCHIVE,
      GRAPH_ACTION.DELETE,
    ]);
  });

  it('shares with the one symbol of sharing', () => {
    expect(graphMenu({ finished: false })[0][1].icon).toBe('share-outline');
  });

  it('draws deleting in the accent', () => {
    const last = graphMenu({ finished: false })[1];
    expect(last[1].danger).toBeTrue();
  });
});
