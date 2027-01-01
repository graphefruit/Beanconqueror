import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { kitchen } from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewFormSheets } from '../../brew-form/brew-form-sheets';
import { BrewNewPage } from '../../brew-form/brew-new.page';
// In the app it loads with the first tap, and no case is to wait for that.
import '../grind-history';

import { DrawnSheets } from './drawn-sheets';

describe('the sheet of the grind sizes as a scale begins the brew', () => {
  let form: OpenedForm<BrewNewPage>;
  let sheets: DrawnSheets;

  beforeEach(async () => {
    runFramesAtOnce();
    sheets = new DrawnSheets();
    TestBed.overrideProvider(ModalController, { useValue: sheets });
    form = new OpenedForm(BrewNewPage, {}, kitchen());
    await form.filled();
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
  const open = async () => {
    void form.get(BrewFormSheets).open('grindHistory');
    await settled(() => sheets.open.length > 0);
  };

  it('closes, but can be opened in the shot', async () => {
    await open();
    expect(sheets.open.length).toBe(1);

    form.session.start('scaleWeight');
    await settled();
    expect(sheets.open).toEqual([]);

    await open();
    expect(sheets.open.length).toBe(1);
  });
});
