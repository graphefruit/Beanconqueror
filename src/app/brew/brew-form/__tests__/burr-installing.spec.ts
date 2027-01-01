import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import type { IMillBurr } from '../../../../interfaces/mill/iMill';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIToast } from '../../../../services/uiToast';
import {
  kitchen,
  mill,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { withInstalled } from '../../../../stores/mills/burr-rules';
import { MillCommands } from '../../../../stores/mills/mill-commands';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { tap } from '../../../../test-utils/tap';
import { DrawnSheets } from '../../sheets/__tests__/drawn-sheets';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewFormSources } from '../brew-form-sources';
import { BrewNewPage } from '../brew-new.page';
import { BURR_OFFER } from '../burr-installing';
// In the app it loads with the first tap, and no case is to wait for that.
import '../../sheets/mill';

import { OpenedForm } from './opened-form';

describe('other burrs for a brew', () => {
  const burr = (uuid: string, name: string) => ({
    name,
    archived: false,
    config: { uuid, unix_timestamp: 1 },
  });
  const COMANDANTE = mill('comandante', {
    burrs: [burr('comandante', 'Original'), burr('nitro', 'Nitro Blade')],
  });
  let form: OpenedForm<BrewNewPage>;
  let sheets: DrawnSheets;
  let said: string[];
  let asked: string[];
  let closed: string[];
  /** Answers the message that offers to install them. */
  let answer: (isWanted: boolean) => void;

  beforeEach(async () => {
    runFramesAtOnce();
    sheets = new DrawnSheets();
    [said, asked, closed] = [[], [], []];
    TestBed.overrideProvider(ModalController, { useValue: sheets });
    TestBed.overrideProvider(Announcer, {
      useValue: { announce: (text: string) => said.push(text) },
    });
    TestBed.overrideProvider(MillCommands, {
      useValue: {
        installBurr: (uuid: string, to: string) => {
          const { mills: stored } = form.get(BrewFormSources).choice();
          const mills = stored.map((one) =>
            one.config.uuid === uuid
              ? {
                  ...one,
                  burrs: withInstalled(one.burrs as IMillBurr[], to, 5),
                }
              : one,
          );
          form.setUp({ mills });
          return Promise.resolve(true);
        },
      },
    });
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'v60' } } },
      kitchen({ mills: [COMANDANTE, mill('niche')] as never, brews: [] }),
    );
    await form.filled();
    const toasts = form.get(UIToast);
    spyOn(toasts, 'showActionToast').and.callFake((text: string) => {
      asked.push(text);
      return new Promise((resolve) => (answer = resolve));
    });
    spyOn(toasts, 'closeToast').and.callFake((key: string) => {
      closed.push(key);
    });
    await chooses('Original');
    asked = [];
  });
  afterEach(() => {
    sheets.clear();
    form.close();
  });

  const settled = async (isThere = () => true) => {
    for (let i = 0; i < 20 || (!isThere() && i < 500); i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await form.drawn();
    }
  };
  const opens = async () => {
    form.find('app-brew-choice button.mill').click();
    await settled(() => sheets.open.length > 0);
  };
  async function chooses(name: string): Promise<void> {
    await opens();
    sheets.top
      .all('[role="radio"]')
      .find((row) => row.textContent?.includes(name))
      ?.click();
    await settled();
    sheets.open.forEach((sheet) => sheet.tap('Apply'));
    await settled();
  }
  const row = () => form.find('app-brew-choice button.mill').innerText;
  const burrOfBrew = () => form.brew.entry().draft.values.mill_burr;

  it('count for it alone, until somebody installs them from the message', async () => {
    await chooses('Nitro Blade');
    expect(asked).toEqual(['Nitro Blade: for this brew only']);
    expect(row()).toContain('Nitro Blade · not installed');

    answer(true);
    await settled();
    expect(row()).toContain('Nitro Blade · installed');
    expect(said).toContain('“Nitro Blade” are installed now');
    expect(form.find('app-note-line').innerText).toContain(
      'Nitro Blade installed',
    );
  });

  it('go out of the grinder again with "Undo" of their choice', async () => {
    await chooses('Nitro Blade');
    answer(true);
    await settled();
    tap(form.find('app-note-line'), 'Undo: Burrs changed');
    await settled();

    expect(burrOfBrew()).not.toBe('nitro');
    expect(row()).toContain('Original · installed');
  });

  it('stay in the grinder where another one was chosen since', async () => {
    await chooses('Nitro Blade');
    answer(true);
    await settled();
    await chooses('niche');
    expect(form.find('app-note-line').innerText).not.toContain('installed');

    tap(form.find('app-note-line'), 'Undo: Grinder changed');
    await settled();
    expect(burrOfBrew()).toBe('nitro');
    expect(row()).toContain('Nitro Blade · installed');
  });

  it('stay in the grinder where they were installed after another choice', async () => {
    await chooses('Nitro Blade');
    answer(false);
    form.get(BrewEntryEditor).chooseBean('kenya');
    await settled();
    await opens();
    sheets.top.tap('Install Nitro Blade');
    await settled();
    await sheets.top.close();
    await settled();
    expect(form.find('app-note-line').innerText).not.toContain('installed');

    tap(form.find('app-note-line'), 'Undo: Bean changed');
    await settled();
    expect(burrOfBrew()).toBe('nitro');
    expect(row()).toContain('Nitro Blade · installed');
  });

  it('can be installed from the list as well, which stays open', async () => {
    await chooses('Nitro Blade');
    answer(false);
    await opens();
    sheets.top.tap('Install Nitro Blade');
    await settled();

    expect(sheets.open.length).toBe(1);
    expect(sheets.top.all('app-sheet-keys button').length).toBe(1);
    expect(document.activeElement?.textContent).toContain('installed');
    expect(closed).toContain(BURR_OFFER);
  });

  it('are not offered any more once others are chosen, or the brew runs', async () => {
    await chooses('Nitro Blade');
    const late = answer;
    closed = [];
    await chooses('Original');
    expect(closed).toContain(BURR_OFFER);
    late(true);
    await settled();
    expect(row()).toContain('Original · installed');

    await chooses('Nitro Blade');
    closed = [];
    form.session.start();
    await settled();
    expect(closed).toContain(BURR_OFFER);
  });
});
