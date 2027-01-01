import { TestBed } from '@angular/core/testing';

import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { Announcer } from '../../../../services/a11y/announcer.service';
import {
  espresso,
  kitchen,
  v60,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { StandInMachine } from '../../../../test-utils/stand-in-machine';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewFormSave } from '../brew-form-save';
import { BrewNewPage } from '../brew-new.page';
import { formFoot } from '../form-foot';
import { MACHINE_OF_BREW } from '../form-machine';
import { KeptDraft } from '../kept-draft';
import { OpenedForm } from './opened-form';

const UNDO = 'TOAST_UNDO_BUTTON';
const type = PreparationDeviceType.XENIA;
const MACHINE = { connectedPreparationDevice: { type } } as object;

describe('a shot that was thrown away in the form of a brew', () => {
  let form: OpenedForm<BrewNewPage>;
  let machine: StandInMachine;
  let said: string[];

  beforeEach(async () => {
    runFramesAtOnce();
    said = [];
    TestBed.overrideProvider(Announcer, {
      useValue: { announce: (text: string) => said.push(text) },
    });
    machine = new StandInMachine();
    machine.isLookedFor(type);
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'espresso' } } },
      kitchen({ methods: [espresso(MACHINE), v60()] }),
    );
    await form.drawn();
    await form.brews({ beverage: 36 });
  });
  afterEach(() => form.close());

  const values = () => form.brew.entry().draft.values;
  const resets = async () => {
    form.session.reset();
    await form.drawn();
  };

  it('comes back with its message, above the bar', async () => {
    expect(form.messages.texts).toEqual([]);

    await resets();
    expect(form.brew.shown().values.brew_beverage_quantity).toBe(0);
    expect(form.messages.texts).toEqual([`BREW_RESET.DONE · ${UNDO}`]);
    expect(form.messages.above).toEqual([formFoot(form.element)]);

    await form.messages.tap(UNDO);
    await form.drawn();
    expect(form.brew.shown().values.brew_beverage_quantity).toBe(36);
    expect(said).toEqual(['Measurements are back']);
    expect(form.messages.texts).toEqual([]);
  });

  it('says so where the grind size has gone with it', async () => {
    form.get(BrewEntryEditor).chooseMill('comandante');
    expect(values().grind_size).toBe('14');

    await resets();
    expect(values().grind_size).toBe('');
    expect(form.messages.texts).toEqual([
      `BREW_RESET.DONE_CLEARED_FOR · ${UNDO}`,
    ]);

    await form.messages.tap(UNDO);
    expect(values().grind_size).toBe('14');
  });

  it('is told of once, whatever the machine says afterwards', async () => {
    const told = spyOn(form.messages, 'showUndoToast').and.callThrough();
    await resets();
    const { reset } = form.brew.undos();

    machine.answers(type, new Map([[3, 'Long pull']]));
    await form.drawn();

    expect(form.brew.undos().reset).not.toBe(reset);
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('is gone for good once the brew is saved without it', async () => {
    await resets();
    void form.get(BrewFormSave).save();
    await form.drawn();

    expect(form.messages.texts).toEqual([]);
  });

  it('is gone for good once the next one has begun', async () => {
    await resets();
    form.session.start();
    await form.drawn();

    expect(form.messages.texts).toEqual([]);
  });

  it('is not told of again with a draft that was reset, nor with a brew that comes back', async () => {
    form.get(BrewEntryEditor).type('grind_weight', '17');
    await resets();
    const draft = form.brew.kept(1);
    await form.messages.timeOut();

    form.get(BrewEntryEditor).beginAnew();
    await form.drawn();
    form.get(BrewEntryEditor).takeBack('anew');
    await form.drawn();
    expect(form.brew.undos().reset).toBeDefined();
    expect(form.messages.texts).toEqual([]);

    form.close();
    TestBed.resetTestingModule();
    const waiting = new KeptDraft();
    waiting.keep(draft);
    TestBed.overrideProvider(KeptDraft, { useValue: waiting });
    form = new OpenedForm(BrewNewPage, {}, kitchen());
    await form.filled();
    expect(form.brew.undos().reset).toBeDefined();
    expect(form.messages.texts).toEqual([]);
  });
});
