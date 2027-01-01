import { TestBed } from '@angular/core/testing';

import { EntityChooser } from '../../../../services/entity-chooser';
import { ScreenLoader } from '../../../../services/screenLoader/screen-loader.service';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import type { SheetModule } from '../../sheets/sheet-opener';
import { AutomaticSave } from '../automatic-save';
import { BrewDuties } from '../brew-duties';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewFormActions } from '../brew-form-actions';
import { BrewFormSave } from '../brew-form-save';
import { BrewFormSheets } from '../brew-form-sheets';
import { BrewNewPage } from '../brew-new.page';
import { DeviceKeys } from '../device-keys';
import { LiveLayer } from '../live-layer';
import { ProfileLink } from '../profile-link';
import type { Told } from '../told';
import { ValueTakes } from '../value-takes';
import { OpenedForm } from './opened-form';

describe('what the parts of the form tell', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage, {
      loadSpecificLastPreparation: { config: { uuid: 'espresso' } },
    });
    await form.drawn();
  });

  afterEach(() => form.close());

  const tell = (told: Told) => form.get(BrewFormActions).run(told);
  const values = () => form.brew.entry().draft.values;

  it('goes into the brew', () => {
    tell({ do: 'enter', field: 'grind_weight', text: '18,5' });
    tell({ do: 'step', by: 1 });
    tell({ do: 'cups', one: true });
    tell({
      do: 'take',
      field: 'grind_size',
      from: 'last',
      text: '13',
    });

    expect(values()).toEqual(
      jasmine.objectContaining({ grind_weight: 18.5, grind_size: '13' }),
    );
    expect(form.brew.entry().oneOfTwoCups).toBeTrue();
  });

  it('is a value that the app or a device has', () => {
    form.brew.open({ by: 'method', method: 'espresso' });
    tell({ do: 'enter', field: 'grind_weight', text: '20' });
    form.get(BrewEntryEditor).chooseMethod('v60');
    tell({ do: 'take', field: 'grind_weight', from: 'suggestion' });
    expect(values().grind_weight).toBe(16);

    // Nobody has weighed or read anything.
    tell({ do: 'take', field: 'grind_weight', from: 'scale' });
    tell({ do: 'take', field: 'tds', from: 'refractometer' });
    expect([values().grind_weight, values().tds]).toEqual([16, 0]);
  });

  it('is the target of the brew, where the state knows whose that is', () => {
    form.brew.open({ by: 'method', method: 'v60' });

    tell({ do: 'target', text: '300' });

    expect(values().brew_quantity).toBe(300);
  });

  it('takes a bean out of several, and the last choice back', async () => {
    const { bean } = values();
    tell({ do: 'photos' });
    expect(form.brew.isBegun()).toBeFalse();
    form.brew.entry().photos.attachments.push('photos/1.jpg');
    tell({ do: 'photos' });
    expect(form.brew.isBegun()).toBeTrue();

    tell({ do: 'removeBean', bean: 0 });
    tell({ do: 'undo' });
    await form.drawn();

    expect(values().bean).toBe(bean);
  });

  it('presses a clock of the form, and a key of the brew session', () => {
    tell({ do: 'clock', field: 'mill_timer', press: 'start' });
    expect(Object.keys(form.brew.clocks.running())).toEqual(['mill_timer']);

    tell({ do: 'press', action: 'tare' });
    expect(form.session.pressed).toEqual(['tare']);
  });

  it('goes on to whoever knows what to do with it', () => {
    const asked: string[] = [];
    const note =
      (what: string) =>
      (...told: unknown[]) => {
        asked.push([what, ...told.map((one) => JSON.stringify(one))].join(' '));
      };
    spyOn(form.get(BrewFormSheets), 'open').and.callFake(
      note('sheet') as never,
    );
    spyOn(form.get(ValueTakes), 'take').and.callFake(note('take'));
    spyOn(form.get(DeviceKeys), 'press').and.callFake(note('device'));
    spyOn(form.get(ProfileLink), 'open').and.callFake(note('link'));
    spyOn(form.get(LiveLayer), 'open').and.callFake(note('live'));
    spyOn(form.get(BrewFormSave), 'save').and.callFake(note('save') as never);
    spyOn(form.get(BrewDuties), 'leave').and.callFake(note('leave'));

    tell({ do: 'open', sheet: 'mill' });
    tell({ do: 'open', sheet: 'bean', bean: 1 });
    tell({ do: 'take', field: 'grind_weight', from: 'scale' });
    tell({ do: 'device', device: 'scale', press: 'again' });
    for (const what of ['link', 'live', 'save', 'close'] as const) {
      tell({ do: what });
    }

    expect(asked).toEqual([
      'sheet "mill" {}',
      'sheet "bean" {"bean":1}',
      'take {"do":"take","field":"grind_weight","from":"scale"}',
      'device {"do":"device","device":"scale","press":"again"}',
      'link',
      'live',
      'save',
      'leave',
    ]);
  });

  it('ends the countdown to a brew that saves itself, whatever it is', () => {
    const stop = spyOn(form.get(AutomaticSave), 'stop');
    const all: Told[] = [{ do: 'notYet' }, { do: 'undo' }, { do: 'photos' }];

    for (const told of all) {
      stop.calls.reset();
      tell(told);
      expect(stop).withContext(told.do).toHaveBeenCalled();
    }
  });
});

describe('the sheets of the form', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(() => {
    runFramesAtOnce();
    // Where something is to be chosen, nobody does.
    const chooser = { choose: () => Promise.resolve(undefined) };
    TestBed.configureTestingModule({
      providers: [{ provide: EntityChooser, useValue: chooser }],
    });
    form = new OpenedForm(BrewNewPage, {});
  });

  afterEach(() => form.close());

  it('load by their names, each with something that opens it', async () => {
    const loader = form.get(ScreenLoader);
    const loaded: SheetModule[] = [];
    const load = async (file: () => Promise<SheetModule>) => {
      loaded.push(await file());
      // Each has its own cases for what it does then.
      return { open: () => undefined };
    };
    spyOn(loader, 'load').and.callFake(load as never);
    const names = [
      'bean anotherBean method mill water vessel tools change sources',
      'grindHistory grinderSetup fields machine import webhook mark timeOfDay',
      'amounts brix extraction devices connect reference graph view menu',
    ]
      .join(' ')
      .split(' ') as Extract<Told, { do: 'open' }>['sheet'][];

    for (const name of names) {
      await form.get(BrewFormSheets).open(name);
    }

    expect(new Set(loaded).size).toBe(names.length);
    for (const { open } of loaded) {
      expect(open).toEqual(jasmine.any(Function));
    }
  });

  it('open nothing yet where they are still to be built', async () => {
    const modules: SheetModule[] = await Promise.all([
      import('../../sheets/connect'),
      import('../../sheets/devices'),
      import('../../sheets/fields'),
      import('../../sheets/graph'),
      import('../../sheets/grinder-setup'),
      import('../../sheets/import-shot'),
      import('../../sheets/menu'),
      import('../../sheets/method'),
      import('../../sheets/mill'),
      import('../../sheets/reference'),
      import('../../sheets/time-of-day'),
      import('../../sheets/tools'),
      import('../../sheets/vessel'),
      import('../../sheets/water'),
      import('../../sheets/webhook'),
    ]);

    for (const { open } of modules) {
      expect(await open({ leadTo: () => undefined })).toBeUndefined();
    }
  });

  it('are told what was tapped, and in a shot which bar has to stay in reach', async () => {
    await form.drawn();
    const asked: object[] = [];
    const open = (how: object) => void asked.push(how);
    spyOn(form.get(ScreenLoader), 'load').and.resolveTo({ open });
    const sheets = form.get(BrewFormSheets);

    await sheets.open('bean', { bean: 1 });
    form.session.start();
    await sheets.open('machine');
    form.session.stop();
    await sheets.open('machine');

    const leadTo = jasmine.any(Function);
    expect(asked).toEqual([
      { bean: 1, leadTo },
      { above: form.find('app-form-foot'), leadTo },
      { leadTo },
    ]);
  });

  it('lead the focus back to the key that was tapped, or to the title where that has gone', async () => {
    await form.filled();
    let closes: (() => void) | undefined;
    const open = () => new Promise<void>((resolve) => (closes = resolve));
    spyOn(form.get(ScreenLoader), 'load').and.resolveTo({ open });
    const closed = async () => {
      closes?.();
      await new Promise((resolve) => setTimeout(resolve));
      await form.drawn();
      return document.activeElement;
    };
    const key = form.find('app-brew-strip .choice.bean');
    // As WebKit does it, which gives a key no focus.
    key.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await form.drawn();
    expect(document.activeElement).not.toBe(key);
    expect(await closed()).toBe(key);

    // Its picture is none for a screen reader.
    form.find('app-brew-strip .pictures button').click();
    await form.drawn();
    expect(await closed()).toBe(key);

    key.click();
    await form.drawn();
    key.remove();
    expect(await closed()).toBe(form.find('h1'));
  });

  it('can lead it somewhere else', async () => {
    await form.filled();
    const elsewhere = form.find('app-fields-card');
    elsewhere.tabIndex = -1;
    const open = () => {
      elsewhere.focus();
      return true;
    };
    spyOn(form.get(ScreenLoader), 'load').and.resolveTo({ open });

    form.find('app-brew-strip button').click();
    await form.drawn();

    expect(document.activeElement).toBe(elsewhere);
  });

  describe('go with the brew that has opened them', () => {
    /** On top of the form, as Ionic has it, until it is closed; it holds one field. */
    let sheet: HTMLIonModalElement | undefined;
    let typed: string[];
    let load: jasmine.Spy;

    beforeEach(async () => {
      await form.filled();
      typed = [];
      const open = () =>
        new Promise<void>((resolve) => {
          sheet = Object.assign(document.createElement('div'), {
            dismiss: () => {
              sheet.remove();
              sheet = undefined;
              resolve();
              return Promise.resolve(true);
            },
          }) as unknown as HTMLIonModalElement;
          const field = document.createElement('input');
          field.addEventListener('blur', () => typed.push(field.value));
          sheet.append(field);
          document.body.append(sheet);
          field.value = '0:07';
          field.focus();
        });
      load = spyOn(form.get(ScreenLoader), 'load').and.resolveTo({ open });
      spyOn(form.questions, 'getTop').and.callFake(() =>
        Promise.resolve(sheet),
      );
      form.session.start();
    });

    afterEach(() => sheet?.remove());

    const opened = async () => {
      void form.get(BrewFormSheets).open('mark');
      await form.drawn();
      expect(sheet).toBeDefined();
    };

    it('as it ends, with what is still typed in them', async () => {
      await opened();
      form.session.stop({ stoppedBy: 'weightReached' });
      expect(typed).toEqual(['0:07']);

      await form.drawn();
      expect(sheet).toBeUndefined();
    });

    it('as it ends, also the first where one has led to another', async () => {
      await opened();
      load.and.resolveTo({ open: () => undefined });
      await form.get(BrewFormSheets).open('reference');

      form.session.stop();
      await form.drawn();
      expect(sheet).toBeUndefined();
    });

    it('also where one is still to come as it ends: it does not open then', async () => {
      const open = jasmine.createSpy('open');
      let loads: (file: object) => void;
      load.and.returnValue(new Promise((resolve) => (loads = resolve)));
      const opening = form.get(BrewFormSheets).open('mark');

      form.session.stop();
      loads({ open });
      await opening;

      expect(open).not.toHaveBeenCalled();
    });

    it('also where one is not there yet, or another above it just closes', async () => {
      await opened();
      const gone = sheet;
      const { dismiss } = gone;
      let tries = 0;
      gone.dismiss = () =>
        ++tries < 3 ? Promise.resolve(false) : dismiss.call(gone);

      form.session.stop();
      for (let i = 0; i < 40 && sheet; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      expect(sheet).toBeUndefined();
    });

    it('and open once, though somebody taps twice', async () => {
      await opened();
      await form.get(BrewFormSheets).open('mark');

      expect(load).toHaveBeenCalledTimes(1);
    });

    it('and leave the focus on the key that has ended it', async () => {
      await opened();
      const done = form.find('app-form-foot .main');
      done.focus();
      form.session.stop();
      await form.drawn();
      await form.drawn();
      expect(sheet).toBeUndefined();
      expect(document.activeElement).toBe(form.find('app-form-foot .main'));
    });

    it('as it is thrown away', async () => {
      await opened();
      form.session.reset();
      await form.drawn();
      expect(sheet).toBeUndefined();
    });

    it('but for nothing else that a brew tells', async () => {
      await opened();
      form.session.mark('firstDrip', 'scale');
      form.session.tell({ kind: 'countsAnew' });
      form.session.tell({ kind: 'reset' });
      await form.drawn();
      expect(sheet).toBeDefined();
    });
  });

  it('open once, also where somebody taps twice while they load', async () => {
    const load = spyOn(form.get(ScreenLoader), 'load').and.resolveTo(undefined);
    const sheets = form.get(BrewFormSheets);

    await Promise.all([sheets.open('mill'), sheets.open('mill')]);
    expect(load).toHaveBeenCalledTimes(1);

    await sheets.open('mill');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('do not open any more where the form has closed while they loaded', async () => {
    await form.drawn();
    const open = jasmine.createSpy('open');
    spyOn(form.get(ScreenLoader), 'load').and.resolveTo({ open });
    const opening = form.get(BrewFormSheets).open('mill');
    form.close();

    await opening;
    expect(open).not.toHaveBeenCalled();
  });
});
