import {
  chooseBean,
  chooseMill,
  choosePreparation,
  chooseSource,
  withOpenChoice,
} from '../brew-choice-rules';
import { EMPTY_VALUES, type BrewDraft, type DraftValues } from '../brew-draft';
import {
  brewAt,
  espresso,
  Kitchen,
  kitchen,
  list,
  mill,
  NEW,
  open,
  settings,
  sourcesOf,
  tool,
  v60,
} from './kitchen-to-brew-in';

const PLAIN = { has_timer: false, has_adjustable_speed: false };

/** The V60 on the Comandante and, before it, an espresso on the Niche, both with all of a grinder. */
const ESPRESSO = brewAt(10, {
  bean: 'kenya',
  method_of_preparation: 'espresso',
  mill: 'niche',
  grind_size: '14',
  mill_timer: 12,
  mill_speed: 900,
  brew_quantity: 40,
  brew_time: 28,
  brew_time_milliseconds: 500,
  method_of_preparation_tools: ['tamper'],
  note: 'sweet',
});
const V60 = brewAt(20, {
  bean: 'kenya',
  method_of_preparation: 'v60',
  mill: 'comandante',
  grind_size: '26',
  mill_timer: 30,
  mill_speed: 60,
  brew_quantity: 250,
  note: 'clear',
});

/** What is stored and what the brew is like as a grinder is chosen. */
interface Asked {
  readonly brews?: Kitchen['brews'];
  readonly as?: Partial<BrewDraft>;
}

/** What another choice does to a brew that was opened with "+". */
describe('another choice', () => {
  const stored = (changes: Partial<Kitchen> = {}) =>
    kitchen({ brews: [ESPRESSO, V60], ...changes });
  const opened = (of: Kitchen): BrewDraft => open(NEW, of).entry.draft;
  /** The espresso in the place of the V60. */
  const asEspresso = (of: Kitchen): Partial<DraftValues> =>
    choosePreparation(opened(of), 'espresso', sourcesOf(of)).values;
  const ofGrinder = ({
    mill: uuid,
    mill_timer,
    mill_speed,
  }: BrewDraft['values']) => [uuid, mill_timer, mill_speed];

  it('of the method fills in what is shown and prefilled with that', () => {
    expect(asEspresso(stored())).toEqual(
      jasmine.objectContaining({ note: 'sweet', brew_quantity: 0 }),
    );

    const own = espresso({
      prefills: true,
      use_custom_parameters: true,
      default_last_coffee_parameters: list(['brew_time']),
    });
    const single = stored({
      settings: settings(false),
      methods: [own, v60({ prefills: true })],
    });
    expect(opened(single).values.note).toBe('clear');
    expect(asEspresso(single)).toEqual(
      jasmine.objectContaining({ brew_time: 28, note: 'clear' }),
    );
  });

  for (const [what, comandante, niche, timer, speed] of [
    ['all of the grinder that it brings', PLAIN, {}, 12, 900],
    ['nothing that this grinder does not have', {}, PLAIN, 0, 0],
  ] as const) {
    const mills = [mill('comandante', comandante), mill('niche', niche)];

    it(`of the method has ${what}`, () => {
      const of = stored({ mills });

      expect(ofGrinder(asEspresso(of) as DraftValues)).toEqual([
        'niche',
        timer,
        speed,
      ]);
    });

    it(`of the source has ${what}`, () => {
      const earlier = brewAt(5, { ...ESPRESSO, method_of_preparation: 'v60' });
      const of = stored({ mills, brews: [earlier, V60] });
      const { values } = chooseSource(opened(of), earlier, sourcesOf(of));

      expect(ofGrinder(values)).toEqual(['niche', timer, speed]);
    });
  }

  it('of the grinder has nothing that this one does not have', () => {
    const of = stored({
      mills: [mill('comandante'), mill('niche', PLAIN)],
      brews: [brewAt(5, { ...ESPRESSO, method_of_preparation: 'v60' }), V60],
    });
    const { values } = chooseMill(opened(of), { mill: 'niche' }, sourcesOf(of));

    expect(ofGrinder(opened(of).values)).toEqual(['comandante', 30, 60]);
    expect(ofGrinder(values)).toEqual(['niche', 0, 0]);
    expect(values.grind_size).toBe('14');
  });

  it('of the grinder names the burrs that are in it, unless others were chosen', () => {
    const burrs = ['niche', 'ssp'].map((uuid, at) => ({
      name: uuid,
      archived: false,
      config: { uuid, unix_timestamp: at + 1 },
    }));
    const [own, ssp] = burrs;
    const burrOf = (
      chosen: Pick<DraftValues, 'mill' | 'mill_burr'>,
      { brews = [ESPRESSO, V60], as = {} }: Asked = {},
      inMill = burrs,
    ) => {
      const mills = [mill('comandante'), mill('niche', { burrs: inMill })];
      const of = stored({ mills, brews });
      const draft: BrewDraft = { ...opened(of), ...as };
      return chooseMill(draft, chosen, sourcesOf(of)).values.mill_burr;
    };

    // Whatever the last brew was made with, it has those that were installed last.
    const installed = [own, { ...ssp, installed_at: 3 }];
    expect(burrOf({ mill: 'niche' })).toBe('niche');
    expect(burrOf({ mill: 'niche' }, {}, installed)).toBe('ssp');
    expect(burrOf({ mill: 'niche', mill_burr: 'ssp' })).toBe('ssp');
    expect(burrOf({ mill: 'comandante' })).toBeUndefined();

    // A stored brew that names none was ground with those that the grinder came with.
    const values = { ...EMPTY_VALUES, mill: 'niche' };
    const edited = { brews: [V60], as: { entry: 'edit', values } } as const;
    expect(burrOf({ mill: 'niche' }, edited)).toBeUndefined();
  });

  it('of the bean has its grind size, as far as the form shows one', () => {
    const brews = [
      brewAt(5, { ...V60, bean: 'brazil', grind_size: '24' }),
      V60,
    ];
    const withBrazil = (of: Kitchen) =>
      chooseBean(opened(of), { bean: 'brazil' }, sourcesOf(of)).values
        .grind_size;
    const { manage_parameters } = settings(true);
    const hidden = settings(true, {
      manage_parameters: { ...manage_parameters, grind_size: false },
    });

    expect(withBrazil(stored({ brews }))).toBe('24');
    expect(withBrazil(stored({ brews, settings: hidden }))).toBe('');
  });

  it('fills in nothing while prefilling is off, but the grind of a grinder that was chosen', () => {
    const off = stored({ settings: settings(false) });
    const chosen = (draft: BrewDraft) =>
      chooseMill(draft, { mill: 'niche' }, sourcesOf(off)).values.grind_size;

    expect(asEspresso(off).note).toBe('');
    expect(opened(off).values.grind_size).toBe('');
    expect(chosen(opened(off))).toBe('14');
    const { draft } = open({ by: 'repeat', brew: ESPRESSO }, off).entry;
    const other = chooseMill(draft, { mill: 'comandante' }, sourcesOf(off));
    expect(chosen(other)).toBe('14');
  });

  it('of a grinder that nobody made fills in nothing while prefilling is off', () => {
    const { draft } = open(NEW, stored({ settings: settings(false) })).entry;
    const of = stored({
      settings: settings(false),
      mills: [mill('comandante', { finished: true }), mill('niche')],
    });
    const { values } = withOpenChoice(draft, sourcesOf(of));

    expect(draft.values.mill).toBe('comandante');
    expect([values.mill, values.grind_size]).toEqual(['niche', '']);
  });

  it('changes nothing else in a stored brew', () => {
    const of = stored();
    const draft: BrewDraft = { ...opened(of), entry: 'edit' };
    const { values } = choosePreparation(draft, 'espresso', sourcesOf(of));

    expect(values).toEqual({
      ...draft.values,
      method_of_preparation: 'espresso',
    });
  });

  it('has the accessories of the method, and a time as the app shows it', () => {
    const tools = [tool('tamper')];
    const timeWith = (milliseconds: boolean) => {
      const of = stored({
        settings: settings(true, { brew_milliseconds: milliseconds }),
        methods: [espresso({ tools }), v60({ tools })],
      });
      const { brew_time, brew_time_milliseconds } = asEspresso(of);
      return [brew_time, brew_time_milliseconds];
    };
    expect(timeWith(true)).toEqual([28, 500]);
    expect(timeWith(false)).toEqual([28, 0]);

    const of = stored({
      methods: [espresso(), v60({ tools })],
      brews: [V60],
    });
    const source = { ...V60, method_of_preparation_tools: ['tamper', 'gone'] };
    expect(
      chooseSource(opened(of), source, sourcesOf(of)).values
        .method_of_preparation_tools,
    ).toEqual(['tamper']);
  });

  it('never brings an archived grinder', () => {
    const of = stored({
      mills: [mill('comandante'), mill('niche', { finished: true })],
    });

    expect(asEspresso(of).mill).toBe('comandante');
  });
});
