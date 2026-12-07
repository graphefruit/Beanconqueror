import de from '../de.json';

// Words Lars settled once for the German app; a later wording pass must not
// bring the former ones back.
describe('the German words for beans in stock and for preparations', () => {
  it('calls the open beans "Vorrätig", in the bean list and in the statistics', () => {
    expect(de.PAGE_BEANS_LIST_OBTAINABLE).toBe('Vorrätig');
    expect(de.STATISTIC_QTY_ACTIVE_BEANS_ONE).toBe('{{count}} vorrätige Bohne');
    expect(de.STATISTIC_QTY_ACTIVE_BEANS_OTHER).toBe(
      '{{count}} vorrätige Bohnen',
    );
    expect(de.STATISTIC_SAY_EMPTY_STOCK).toBe(
      'Bei den vorrätigen Bohnen gibt es dazu nichts.',
    );
    expect(JSON.stringify(de).match(/[^"]*beziehbar[^"]*/gi)).toBeNull();
  });

  it('names the preparations of the statistics by the one word "Zubereitung"', () => {
    expect(de.PAGE_STATISTICS_DIFFERENT_PREPARATION_METHOD).toBe(
      'Zubereitungen',
    );
    expect(de.STATISTICS_PREPARATION_USAGES).toBe(
      'Verwendungen je Zubereitung',
    );
  });
});
