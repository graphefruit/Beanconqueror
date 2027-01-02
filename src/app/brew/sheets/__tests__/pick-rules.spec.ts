import moment from 'moment';

import type { IMill } from '../../../../interfaces/mill/iMill';
import {
  espresso,
  mill,
  v60,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { millKeyOf, millOfKey } from '../../../../stores/mills/mill-key';
import { methodPicks, type MethodPickFacts } from '../method-pick-rules';
import { millPicks, pickedMill, type MillPickFacts } from '../mill-pick-rules';

const t = (key: string, params?: object) =>
  params ? `${key} ${Object.values(params).join(' ')}` : key;

describe('the methods to choose from', () => {
  const NOW = moment('2027-01-01T12:00');
  const facts = (changes: Partial<MethodPickFacts> = {}): MethodPickFacts => ({
    open: [espresso(), v60()],
    archive: [],
    chosen: 'espresso',
    usage: new Map(),
    machineOf: () => '',
    words: {
      t,
      language: 'en',
      formats: { date: 'D MMM', withYear: 'D MMM YYYY' },
      now: NOW,
    },
    ...changes,
  });
  const notes = (changes?: Partial<MethodPickFacts>) =>
    methodPicks(facts(changes)).blocks.map(({ rows: [row] }) => row.notes);

  it('have their style, and when each was used', () => {
    const at = NOW.clone().subtract(20, 'days').unix();
    const usage = new Map([
      ['v60', { lastBrew: { config: { unix_timestamp: at } } }],
    ]);
    const [first, second] = notes({ usage: usage });
    expect(first.length).toBe(1);
    expect(second[0]).toContain('PREPARATION_DETAIL_LAST');
    expect(methodPicks(facts()).blocks[0].rows[0].key).toBe('espresso');
  });

  it('say how the machine of the brew stands, and of another that it will connect', () => {
    const machineOf = () => 'Sanremo YOU';
    const stands = (isThere: boolean) => ({ text: 'connected', isThere });
    const [chosen, other] = notes({ machineOf, stands: stands(false) });
    expect(chosen.at(-1)).toBe('Sanremo YOU connected');
    expect(other.at(-1)).toBe('BREW_PICK.CONNECTS Sanremo YOU');
    const [live] = methodPicks(
      facts({ machineOf, stands: stands(true) }),
    ).blocks;
    expect(live.rows[0].live).toBe('Sanremo YOU connected');
    expect(live.rows[0].notes.length).toBe(1);
    // Of a shot that is over nobody asks.
    expect(notes({ machineOf })[0].length).toBe(1);
  });
});

describe('the grinders to choose from', () => {
  const burr = (uuid: string, name: string, archived = false) => ({
    name,
    archived,
    config: { uuid, unix_timestamp: 1 },
  });
  const COMANDANTE = mill('comandante', {
    burrs: [burr('comandante', 'Stock'), burr('nitro', 'Nitro Blade')],
  }) as unknown as IMill;
  const NICHE = mill('niche') as unknown as IMill;
  const facts = (changes: Partial<MillPickFacts> = {}): MillPickFacts => ({
    open: [NICHE, COMANDANTE],
    archive: [],
    chosen: { mill: 'comandante' },
    keepsBurr: false,
    lastGrind: () => '',
    bean: 'Kiambu',
    method: 'V60',
    t,
    ...changes,
  });

  it('have the last grind size with the bean, or say that there is none', () => {
    const { blocks } = millPicks(
      facts({
        lastGrind: ({ config }, one) =>
          config.uuid === 'niche' ? '14,5' : one === 'nitro' ? '21 clicks' : '',
      }),
    );
    expect(blocks[0].rows[0].end?.value).toEqual({ number: '14,5', unit: '' });
    const [stock, nitro] = blocks[1].rows;
    expect(stock.end).toEqual({ label: 'BREW_PICK.NEVER' });
    expect(nitro.end?.value).toEqual({ number: '21', unit: 'clicks' });
  });

  it('have a row for each of several burrs, and mark those that are in it', () => {
    const { blocks, foot } = millPicks(facts());
    expect(blocks[0].head).toBeUndefined();
    expect(blocks[1].head?.name).toBe('comandante');
    expect(blocks[1].rows.map(({ name, mark }) => [name, !!mark])).toEqual([
      ['Stock', true],
      ['Nitro Blade', false],
    ]);
    expect(foot).toBe('BREW_PICK.GRINDS_OF Kiambu V60 BREW_PICK.BURRS_ONCE');
    expect(millPicks(facts({ open: [NICHE], bean: '' })).foot).toBeUndefined();
  });

  it('know what the brew has, without burrs as those that the grinder came with', () => {
    expect(pickedMill(facts())).toBe(millKeyOf('comandante', 'comandante'));
    expect(
      pickedMill(facts({ chosen: { mill: 'comandante', burr: 'nitro' } })),
    ).toBe(millKeyOf('comandante', 'nitro'));
    expect(pickedMill(facts({ chosen: { mill: 'niche' } }))).toBe(
      millKeyOf('niche'),
    );
    expect(millOfKey(millKeyOf('niche'))).toEqual({ mill: 'niche' });
    expect(millOfKey(millKeyOf('a', 'b'))).toEqual({
      mill: 'a',
      mill_burr: 'b',
    });
  });

  it('keep burrs from the archive for a brew that was made with them', () => {
    const old = mill('comandante', {
      burrs: [burr('comandante', 'Stock'), burr('nitro', 'Nitro', true)],
    }) as unknown as IMill;
    const chosen = { mill: 'comandante', burr: 'nitro' };
    const rows = (keepsBurr: boolean) =>
      millPicks(facts({ open: [old], chosen, keepsBurr })).blocks[0].rows;
    expect(rows(false).length).toBe(1);
    expect(rows(true).map(({ name }) => name)).toEqual(['Stock', 'Nitro']);
  });
});
