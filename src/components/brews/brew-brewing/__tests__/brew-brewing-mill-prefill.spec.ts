import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { IMill, IMillBurr } from '../../../../interfaces/mill/iMill';
import { prefillIndex } from '../../../../stores/brews/brew-prefill-index';
import { BrewBrewingComponent } from '../brew-brewing.component';

function burr(uuid: string, name: string, at: number): IMillBurr {
  return {
    config: { uuid, unix_timestamp: at },
    name,
    archived: false,
  };
}

function mill(uuid: string, name: string, burrs?: IMillBurr[]): IMill {
  return {
    name,
    finished: false,
    config: { uuid, unix_timestamp: 1 },
    ...(burrs ? { burrs } : {}),
  } as unknown as IMill;
}

let counter = 0;
function stored(fields: Record<string, unknown>): Record<string, unknown> {
  counter++;
  return {
    config: { uuid: `brew-${counter}`, unix_timestamp: counter },
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill_speed: 0,
    mill_timer: 0,
    mill_timer_milliseconds: 0,
    ...fields,
  };
}

/**
 * The grind fields of a new brew follow a change of grinder or burrs,
 * unless the user has set them; an edited brew keeps what was stored.
 */
describe('BrewBrewingComponent when the grinder changes', () => {
  let component: BrewBrewingComponent;
  let settings: Settings;
  let mills: IMill[];
  let brews: Record<string, unknown>[];
  let announced: string[];
  let timerSet: [number, number][];

  beforeEach(() => {
    settings = new Settings();
    for (const field of ['grind_size', 'mill_speed', 'mill_timer'] as const) {
      settings.manage_parameters[field] = true;
    }
    const preparation = new Preparation();
    preparation.use_custom_parameters = false;
    mills = [
      mill('niche', 'Niche'),
      mill('comandante', 'Comandante'),
      mill('df64', 'DF64', [
        burr('df64', 'Original', 1),
        burr('ssp', 'SSP', 2),
      ]),
    ];
    brews = [];
    announced = [];
    timerSet = [];

    const data = new Brew();
    data.bean = 'kenya';
    data.method_of_preparation = 'espresso';
    data.mill = 'niche';
    data.grind_size = '14';
    data.mill_speed = 900;
    data.mill_timer = 12;
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    spyOn(data, 'getMill').and.returnValue(undefined);
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data,
      settings,
      isEdit: false,
      brewTemplate: undefined,
      choosenPreparation: preparation,
      mill: { set: () => undefined },
      touchedGrind: new Set(),
      millStore: { entries: () => mills },
      prefill: { index: () => prefillIndex(brews) },
      brewUsage: {
        storedBrewsOf: (_key: string, uuid: string) =>
          brews.filter((brew) => brew.mill === uuid),
      },
      announcer: {
        announce: (message: string) => announced.push(message),
      },
      translate: {
        instant: (key: string, params: Record<string, string>) =>
          `${key} ${params.mill} ${params.value}`,
      },
      brewMillTimer: {
        setTime: (seconds: number, ms: number) => timerSet.push([seconds, ms]),
        getSeconds: () => 12,
        getMilliseconds: () => 0,
      },
    });
  });

  function choose(uuid: string, burrUuid?: string): void {
    component.data.mill = uuid;
    component.data.mill_burr = burrUuid;
    component.millChosen();
  }

  it('takes the grind of the new grinder instead of keeping that of the one before', () => {
    brews.push(stored({ mill: 'comandante', grind_size: '22' }));

    choose('comandante');

    expect(component.data.grind_size).toBe('22');
    expect(component.data.mill_speed).toBe(0);
    expect(component.data.mill_timer).toBe(0);
    expect(timerSet).toEqual([[0, 0]]);
    expect(announced).toEqual(['BREW.GRIND_PREFILLED_BEAN Comandante 22']);
  });

  it('empties the grind when the new grinder has none and says so', () => {
    choose('comandante');

    expect(component.data.grind_size).toBe('');
    expect(announced).toEqual(['BREW.GRIND_EMPTIED Comandante ']);
  });

  it('names a value of another bean as the last with this grinder', () => {
    brews.push(
      stored({ mill: 'comandante', bean: 'brazil', grind_size: '20' }),
    );

    choose('comandante');

    expect(announced).toEqual(['BREW.GRIND_PREFILLED_MILL Comandante 20']);
  });

  it('keeps what the user has set', () => {
    brews.push(
      stored({ mill: 'comandante', grind_size: '22', mill_speed: 600 }),
    );
    component.touchGrind('grind_size');
    component.millTimerChanged(undefined);

    choose('comandante');

    expect(component.data.grind_size).toBe('14');
    expect(component.data.mill_speed).toBe(600);
    expect(announced).toEqual([]);
  });

  it('keeps the stored values of an edited brew', () => {
    brews.push(stored({ mill: 'comandante', grind_size: '22' }));
    component.isEdit = true;

    choose('comandante');

    expect(component.data.grind_size).toBe('14');
    expect(announced).toEqual([]);
  });

  it('lets only the grind follow when a brew is repeated', () => {
    brews.push(
      stored({ mill: 'comandante', grind_size: '22', mill_speed: 600 }),
    );
    component.brewTemplate = new Brew();

    choose('comandante');

    expect(component.data.grind_size).toBe('22');
    expect(component.data.mill_speed).toBe(900);
    expect(component.data.mill_timer).toBe(12);
  });

  it('leaves fields that are not shown', () => {
    settings.manage_parameters.mill_speed = false;
    brews.push(stored({ mill: 'comandante', grind_size: '22' }));

    choose('comandante');

    expect(component.data.mill_speed).toBe(900);
  });

  it('follows the chosen burrs, else the installed ones', () => {
    brews.push(
      stored({ mill: 'df64', grind_size: '14' }),
      stored({ mill: 'df64', mill_burr: 'ssp', grind_size: '38.5' }),
    );

    choose('df64', 'df64');
    expect(component.data.grind_size).toBe('14');
    expect(announced.pop()).toBe('BREW.GRIND_PREFILLED_BEAN DF64, Original 14');

    choose('df64');
    expect(component.data.grind_size).toBe('38.5');
    expect(announced.pop()).toBe('BREW.GRIND_PREFILLED_BEAN DF64, SSP 38.5');
  });

  it('does nothing for a grinder that is no longer stored', () => {
    choose('gone');

    expect(component.data.grind_size).toBe('14');
    expect(announced).toEqual([]);
  });
});
