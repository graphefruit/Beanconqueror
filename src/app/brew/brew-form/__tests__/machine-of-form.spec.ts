import type { ComponentRef, Type } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import {
  BrewSurroundings,
  METHOD,
  OTHER_METHOD,
  storedData,
} from '../../../../brew-session/__tests__/brew-surroundings';
import { tapWire } from '../../../../brew-session/__tests__/fake-network';
import {
  aMeticulous,
  CLOSES_SOCKET,
  MachineStub,
  OPENS_SOCKET,
  SanremoStub,
  START_P1,
} from '../../../../brew-session/__tests__/machine-stubs';
import { Move2Stub } from '../../../../brew-session/__tests__/move2-stub';
import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import type { BrewSession } from '../../../../brew-session/brew-session';
import { BrewSessions } from '../../../../brew-session/brew-sessions.service';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { advance } from '../../../../test-utils/fake-clock';
import { NewBrewForm } from '../../../../test-utils/new-brew-form';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BREW_SESSION } from '../brew-form-session';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import { MACHINE_OF_BREW, type MachineOfBrew } from '../form-machine';

const { SANREMO_YOU, MOVE2 } = PreparationDeviceType;
/** Longer than each search for a machine takes. */
const SEARCHED_MS = 40_000;

/** The page as the app has it: its session runs the brew, and what it asks of a machine goes there. */
describe('the machine of the form of a brew', () => {
  let around: BrewSurroundings;
  let page: ComponentFixture<BrewNewPage | BrewStoredPage>;
  let stubs: readonly MachineStub[];
  let wire: readonly string[];
  /** What a driver logs of a machine that goes. */
  let unseen: readonly string[];

  beforeEach(() => {
    around = new BrewSurroundings();
    wire = tapWire();
    unseen = [];
  });

  afterEach(async () => {
    page.destroy();
    await advance(SEARCHED_MS);
    expect([...around.errors, ...around.running()])
      .withContext('gone wrong unseen, or still going on')
      .toEqual(unseen.map((what) => jasmine.stringContaining(what)));
    stubs.forEach((stub) => stub.uninstall?.());
    around.tearDown();
  });

  async function open(
    form: Type<BrewNewPage | BrewStoredPage>,
    machine: MachineStub,
    other?: MachineStub,
  ): Promise<void> {
    stubs = [machine, other].filter((stub) => stub !== undefined);
    const isNew = form === BrewNewPage;
    // This is about what the page holds, which is there without what it shows.
    TestBed.overrideComponent(form, { set: { template: '' } });
    await around.setUp(
      storedData({
        mode: isNew ? 'form' : 'edit',
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        machine,
        otherMethod: { machine: other },
        settings: { bluetooth_scale_listening_threshold_active: true },
      }),
      [
        ...NewBrewForm.providers(around),
        { provide: BrewSessions, useClass: BrewSessions },
      ],
    );
    around.speakEnglish();
    stubs.forEach((stub) => stub.install());
    page = TestBed.createComponent(form);
    if (!isNew) {
      const [brew] = TestBed.inject(UIBrewStorage).getAllEntries();
      (page.componentRef as ComponentRef<unknown>).setInput('brew', brew);
    }
    await advance(1000);
  }
  const of = <T>(token: Parameters<typeof page.componentRef.injector.get>[0]) =>
    page.debugElement.injector.get(token) as T;
  const session = () => of<BrewSession>(BREW_SESSION);
  const editor = () => of<BrewEntryEditor>(BrewEntryEditor);
  const stands = () => {
    const { type, connected } =
      of<MachineOfBrew>(MACHINE_OF_BREW).connection() ?? {};
    return [type, connected];
  };

  it('is looked for as the form opens, started with the brew and read until its end', async () => {
    const machine = new SanremoStub();
    await open(BrewNewPage, machine);
    expect(stands()).toEqual([SANREMO_YOU, true]);
    expect(machine.brews).toBeFalse();

    session().press('start');
    await advance(6000);
    expect(wire).toContain(START_P1);
    expect(machine.brews).toBeTrue();

    session().press('finish');
    await advance(3000);
    expect(machine.brews).toBeFalse();
    const state = session().state();
    const bars = state.phase === 'done' ? state.shot.flow.pressureFlow : [];
    expect(
      Math.max(...bars.map(({ actual_pressure }) => actual_pressure)),
    ).toBe(9);
  });

  it('leaves the start to the first weight where it has gone', async () => {
    const machine = aMeticulous();
    await open(BrewNewPage, machine);
    const scale = new RecordedScale();
    around.setScale(scale);
    await advance(1000);
    machine.goAway();
    await advance(1000);
    expect(session().offers().has('waitForScale')).toBeTrue();

    session().press('waitForScale');
    await advance(3000);
    expect(session().state()).toEqual({ phase: 'waiting', for: 'scale' });

    scale.put({ brew: 5 });
    scale.report();
    await advance(1000);
    expect(session().state().phase).toBe('running');
    session().press('reset');
    around.setScale(null);
    unseen = ['METICULOUS - We could not connect'];
  });

  it('is let go as the form closes', async () => {
    await open(BrewNewPage, aMeticulous());
    expect(wire).toContain(OPENS_SOCKET);
    page.destroy();
    await advance();
    expect(wire).toContain(CLOSES_SOCKET);
  });

  it('is let go as well where it is still looked for', async () => {
    const machine = new Move2Stub();
    machine.goAway();
    await open(BrewNewPage, machine);
    expect(stands()).toEqual([MOVE2, undefined]);
    // What would still go on then fails each of these.
    page.destroy();
  });

  it('is that of another method once that is chosen', async () => {
    await open(BrewNewPage, aMeticulous(), new Move2Stub());
    editor().chooseMethod(OTHER_METHOD);
    await advance();
    expect(wire).toContain(CLOSES_SOCKET);
    expect(stands()).toEqual([MOVE2, undefined]);

    await advance(SEARCHED_MS);
    expect(stands()).toEqual([MOVE2, true]);
  });

  it('stays alone where a stored brew is put right, until that is recorded anew', async () => {
    await open(BrewStoredPage, new SanremoStub(), new Move2Stub());
    editor().type('grind_size', '12');
    editor().chooseMethod(OTHER_METHOD);
    await advance(SEARCHED_MS);
    editor().chooseMethod(METHOD);
    await advance(SEARCHED_MS);
    expect(wire).toEqual([]);
    expect(stands()).toEqual([undefined, undefined]);

    expect(editor().beginAnew()).toBeTrue();
    await advance(1000);
    expect(stands()).toEqual([SANREMO_YOU, true]);
    expect(wire).toEqual(['GET /api/runtime']);
  });
});
