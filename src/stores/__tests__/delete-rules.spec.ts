import {
  beansRoastedFrom,
  brewsDeletedWith,
  deleteBeanQuestion,
  deleteBeanSheet,
  deleteQuestion,
  StoredEntry,
  uuidsWhere,
} from '../delete-rules';

const stored = (uuid: string, fields: Record<string, unknown> = {}) =>
  ({ config: { uuid }, ...fields }) as StoredEntry;

describe('delete rules', () => {
  const beans = [
    stored('roast-1', { bean_roast_information: { bean_uuid: 'green' } }),
    stored('bought'),
    stored('older', { bean_roast_information: null }),
    stored('roast-2', { bean_roast_information: { bean_uuid: 'green' } }),
    stored('roast-other', { bean_roast_information: { bean_uuid: 'other' } }),
  ];
  const brews = [
    stored('b1', {
      bean: 'roast-1',
      mill: 'mill',
      method_of_preparation: 'v60',
    }),
    stored('b2', { bean: 'bought', mill: 'mill' }),
    stored('b3', { bean: 'roast-2', method_of_preparation: 'v60' }),
    stored('b4', { bean: 'green', mill: 'other' }),
    null,
    stored('b5', { bean: 'roast-other' }),
  ];

  it('finds the uuids of matching entries and skips holes and entries without one', () => {
    expect(
      uuidsWhere(
        [stored('a', { x: 1 }), null, { x: 1 }, stored('b')],
        (_entry) => _entry.x === 1,
      ),
    ).toEqual(['a']);
  });

  it('finds the beans roasted from a green bean', () => {
    expect(beansRoastedFrom(beans, 'green')).toEqual(['roast-1', 'roast-2']);
    expect(beansRoastedFrom(beans, 'none')).toEqual([]);
  });

  for (const [owner, uuid, expected] of [
    ['bean', 'roast-1', ['b1']],
    ['bean', 'bought', ['b2']],
    ['mill', 'mill', ['b1', 'b2']],
    ['preparation', 'v60', ['b1', 'b3']],
    // A green bean is no bean: b4 names it as one and stays.
    ['greenBean', 'green', ['b1', 'b3']],
    ['greenBean', 'other', ['b5']],
    ['mill', 'unknown', []],
  ] as const) {
    it(`deletes the brews ${JSON.stringify(expected)} with the ${owner} ${uuid}`, () => {
      expect(brewsDeletedWith(owner, uuid, { beans, brews })).toEqual([
        ...expected,
      ]);
    });
  }

  for (const [count, key] of [
    [0, 'DELETE_BEAN_QUESTION_NONE'],
    [1, 'DELETE_BEAN_QUESTION_ONE'],
    [2, 'DELETE_BEAN_QUESTION_OTHER'],
    [30000, 'DELETE_BEAN_QUESTION_OTHER'],
  ] as const) {
    it(`asks with ${key} for ${count} brews`, () => {
      expect(deleteQuestion('DELETE_BEAN_QUESTION', count, 'en')).toBe(key);
    });
  }

  it('chooses the plural form of the language', () => {
    expect(deleteQuestion('DELETE_BEAN_QUESTION', 22, 'pl')).toBe(
      'DELETE_BEAN_QUESTION_FEW',
    );
    expect(deleteQuestion('DELETE_BEAN_QUESTION', 5, 'ru')).toBe(
      'DELETE_BEAN_QUESTION_MANY',
    );
  });

  it('asks without brews with _NONE, also where 0 counts as one', () => {
    expect(deleteQuestion('DELETE_BEAN_QUESTION', 0, 'fr')).toBe(
      'DELETE_BEAN_QUESTION_NONE',
    );
  });

  it('asks for a bean in the plural form of the language', () => {
    expect(
      deleteBeanQuestion('DELETE_BEAN_QUESTION', { deleted: 2, kept: 2 }, 'ru'),
    ).toEqual([
      { key: 'DELETE_BEAN_QUESTION_FEW', params: { count: 2 } },
      { key: 'DELETE_BEAN_KEEPS_BREWS_FEW', params: { count: 2 } },
    ]);
  });
  describe('the delete sheet of a bean', () => {
    it('counts the brews that go along, without a sentence about others', () => {
      expect(deleteBeanSheet({ deleted: 3, kept: 0 }, 'en')).toEqual({
        brews: 3,
        titlePlural: 'BEAN_DELETE_SHEET_TITLE',
        textPlural: 'BEAN_DELETE_SHEET_TEXT',
        deletePlural: 'BEAN_DELETE_SHEET_DELETE',
      });
    });

    it('names the brews that keep their other beans in the plural form of the language', () => {
      expect(deleteBeanSheet({ deleted: 1, kept: 2 }, 'ru').kept).toEqual({
        key: 'DELETE_BEAN_KEEPS_BREWS_FEW',
        params: { count: 2 },
      });
    });

    it('counts the brews that stay when none goes along', () => {
      expect(deleteBeanSheet({ deleted: 0, kept: 2 }, 'en')).toEqual({
        brews: 2,
        titlePlural: 'BEAN_DELETE_SHEET_TITLE',
        textPlural: 'BEAN_DELETE_SHEET_TEXT_KEPT',
        deletePlural: 'BEAN_DELETE_SHEET_DELETE_KEPT',
      });
    });
  });
});
