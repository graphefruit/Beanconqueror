import {
  Injector,
  runInInjectionContext,
  type WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Announcer } from '../../../../services/a11y/announcer.service';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewEntryEditor } from '../../brew-form/brew-entry-editor';
import { BrewFormSources } from '../../brew-form/brew-form-sources';
import { BrewNewPage } from '../../brew-form/brew-new.page';
import { open as openAmounts } from '../amounts';
import { open as openBrix } from '../brix';
import { open as openExtraction } from '../extraction';
import type { SheetOpener } from '../sheet-opener';
import { DrawnSheets } from './drawn-sheets';

describe('what works something out for a brew', () => {
  let form: OpenedForm<BrewNewPage>;
  let sheets: DrawnSheets;
  let said: jasmine.Spy<Announcer['announce']>;

  // Like the last brew, a filter with 16 g and 260 g of water.
  beforeEach(async () => {
    runFramesAtOnce();
    sheets = new DrawnSheets();
    TestBed.overrideProvider(ModalController, { useValue: sheets });
    form = new OpenedForm(BrewNewPage);
    said = spyOn(TestBed.inject(Announcer), 'announce');
    await form.filled();
  });
  afterEach(() => {
    sheets.clear();
    form.close();
  });

  const values = () => form.brew.shown().values;
  const cell = (name: string) =>
    sheets.top
      .all('app-cell')
      .find((one) => one.textContent.trim().startsWith(name));
  const field = (name: string) => cell(name).querySelector('input');
  /** A value that is only read, "Calculated weight: 221,5 grams". */
  const read = (name: string) =>
    cell(name).querySelector('[role="group"]').ariaLabel;
  const key = (name: string) =>
    sheets.top
      .all('app-sheet-keys button')
      .find((one) => (one.ariaLabel ?? one.textContent).includes(name));

  async function settled(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await form.drawn();
  }
  async function open(opener: SheetOpener): Promise<void> {
    runInInjectionContext(
      form.get(Injector as never),
      () => void opener({ leadTo: () => undefined }),
    );
    await settled();
  }
  async function type(name: string, text: string): Promise<void> {
    field(name).value = text;
    field(name).dispatchEvent(new Event('input', { bubbles: true }));
    await settled();
  }

  describe('the units of the amounts and their calculator', () => {
    const units = () =>
      sheets.top
        .all('[role="radiogroup"]')
        .map((group) => [
          group.ariaLabel,
          group.querySelector('[aria-checked="true"]')?.textContent.trim(),
        ]);

    it('counts each amount in what is chosen, at once and without another number', async () => {
      await open(openAmounts);
      expect(units()).toEqual([
        ['Unit of Amount of water', 'Grams (g)'],
        ['Unit of Beverage quantity', 'Grams (g)'],
      ]);

      sheets.top.tap('Millilitres (ml)');
      await settled();

      expect(units()[0][1]).toBe('Millilitres (ml)');
      expect(units()[1][1]).toBe('Grams (g)');
      expect(values().brew_quantity).toBe(260);
      expect(values().brew_quantity_type as string).toBe('ML');
      expect(sheets.open.length).toBe(1);
    });

    it('close as a scale begins the brew, whose amount has no unit to choose then', async () => {
      await open(openAmounts);

      form.session.sources.set(sourcesWith({ scale: true }));
      form.session.start();
      await settled();
      await settled();

      expect(sheets.open).toEqual([]);
    });

    it('has the vessel of the brew in it, and takes the beverage over once it knows both weights', async () => {
      const { equipment } = TestBed.inject(BrewFormSources);
      (equipment as WritableSignal<unknown>).set({
        waters: [],
        vessels: [{ name: 'Jug', weight: 238, config: { uuid: 'jug' } }],
      });
      form.get(BrewEntryEditor).put('vessel', { vessel: 'jug' });
      await open(openAmounts);
      expect(field('Vessel weight').value).toBe('238');
      expect(read('Calculated weight')).toBe('Calculated weight: empty');
      expect(key('Take over').ariaDisabled).toBe('true');

      await type('Total weight', '459,5');
      expect(read('Calculated weight')).toBe('Calculated weight: 221.5 grams');
      expect(key('Take over').ariaDisabled).toBeNull();
      expect(key('Take over').ariaLabel).toBe(
        'Take over calculated weight as beverage quantity',
      );
      key('Take over').click();
      await settled();

      expect(sheets.open).toEqual([]);
      expect(values().brew_beverage_quantity).toBe(221.5);
      expect(form.brew.shown().from.brew_beverage_quantity).toBe('own');
      expect(said.calls.allArgs()).toEqual([
        ['Beverage quantity: 221,5 grams'],
      ]);
    });

    it('takes nothing over where the vessel would weigh more, nor with "Close"', async () => {
      await open(openAmounts);
      await type('Vessel weight', '300');
      await type('Total weight', '260');
      expect(key('Take over').ariaDisabled).toBe('true');
      key('Take over').click();
      await settled();
      expect(sheets.open.length).toBe(1);

      await type('Total weight', '500');
      key('Close').click();
      await settled();
      expect(sheets.open).toEqual([]);
      expect(form.brew.shown().from.brew_beverage_quantity).toBe('empty');
      expect(said).not.toHaveBeenCalled();
    });

    it('has only the amounts that the brew has', async () => {
      form.get(BrewEntryEditor).chooseMethod('espresso');
      await open(openAmounts);
      expect(units().map(([name]) => name)).toEqual([
        'Unit of Beverage quantity',
      ]);
      expect(sheets.top.options.cssClass).toContain('bq-sheet');
    });
  });

  describe('Brix', () => {
    it('becomes TDS as it is typed, and is taken over', async () => {
      await open(openBrix);
      // What openSheet() gives the focus to.
      expect(cell('Degrees Brix').hasAttribute('data-sr-focus')).toBeTrue();
      expect(form.tracked).toContain('BRIX_CALCULATION');

      await type('Degrees Brix', '1,8');
      expect(read('Total dissolved solids (TDS)')).toBe(
        'Total dissolved solids (TDS): 1.43 percent',
      );
      expect(key('Take over').ariaLabel).toBe('Take over TDS');
      key('Take over').click();
      await settled();

      expect(sheets.open).toEqual([]);
      expect(values().tds).toBe(1.43);
      expect(form.brew.shown().from.tds).toBe('own');
      expect(said.calls.allArgs()).toEqual([
        ['Total dissolved solids (TDS): 1,43 percent'],
      ]);
    });

    it('is nothing as long as it is 0', async () => {
      await open(openBrix);
      await type('Degrees Brix', '0');

      expect(read('Total dissolved solids (TDS)')).toContain('empty');
      expect(key('Take over').ariaDisabled).toBe('true');
    });
  });

  for (const [name, opener] of [
    ['Total weight', openAmounts],
    ['Degrees Brix', openBrix],
  ] as const) {
    it(`leaves the field with Enter, so that the keyboard goes: ${name}`, async () => {
      await open(opener);
      field(name).focus();
      await type(name, '8');
      expect(document.activeElement).toBe(field(name));

      field(name).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );

      expect(document.activeElement).not.toBe(field(name));
      expect(field(name).value).toBe('8');
      expect(sheets.open.length).toBe(1);
    });
  }

  describe('the extraction chart', () => {
    const chart = () => sheets.top.find('svg[role="img"]').ariaLabel;

    /** 16 g of coffee, and this in the cup. */
    async function opened(tds: number, grams: number): Promise<void> {
      const editor = form.get(BrewEntryEditor);
      editor.put('tds', { tds });
      editor.put('brew_beverage_quantity', { brew_beverage_quantity: grams });
      await form.drawn();
      await open(openExtraction);
    }

    it('shows the brew with its values above it, and says whether that is ideal', async () => {
      await opened(1.4, 240);

      expect(form.tracked).toContain('EXTRACTION_GRAPH');
      expect(chart()).toBe(
        'Extraction chart: TDS 1.4 %, extraction yield 21 %, within the target range',
      );
      expect(
        sheets.top.find('.values').textContent.replace(/\s+/g, ' ').trim(),
      ).toMatch(/^TDS 1.4 %.*Extraction yield 21 %$/);
      expect(sheets.top.all('.point').length).toBe(1);
      expect(
        sheets.top.all('.tick').map(({ textContent }) => textContent),
      ).toContain('1.1');
      expect(sheets.top.all('.off')).toEqual([]);
    });

    it('writes the yield as its field does', async () => {
      await opened(1.38, 221.5);
      expect(chart()).toContain('extraction yield 19.1 %');
    });

    it('says so where the brew lies beside what is ideal', async () => {
      await opened(1.6, 240);
      expect(chart()).toContain('24 %, outside the target range');
      expect(sheets.top.all('.off')).toEqual([]);
    });

    it('says so where it lies outside of the chart', async () => {
      await opened(2.4, 240);
      expect(chart()).toContain('outside the target range');
      expect(sheets.top.find('.off').textContent).toBe(
        'The value lies outside the chart.',
      );
    });
  });
});
