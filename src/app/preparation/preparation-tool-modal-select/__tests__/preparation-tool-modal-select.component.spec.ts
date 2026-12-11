import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { PreparationToolModalSelectComponent } from '../preparation-tool-modal-select.component';

function tool(uuid: string, name: string, archived = false) {
  return { name, archived, config: { uuid, unix_timestamp: 1 } };
}

const V60 = {
  config: { uuid: 'v60' },
  tools: [
    tool('paper', 'Paper filter'),
    tool('cloth', 'Cloth filter', true),
    tool('metal', 'Metal filter'),
  ],
};
const JEBENA = { config: { uuid: 'jebena' }, tools: [tool('pot', 'Pot')] };

describe('PreparationToolModalSelectComponent', () => {
  let dismiss: jasmine.Spy;
  let entries: ReturnType<typeof signal<unknown[]>>;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    entries = signal<unknown[]>([V60, JEBENA]);
    TestBed.configureTestingModule({
      imports: [PreparationToolModalSelectComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: PreparationStore, useValue: { entries } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(
      PreparationToolModalSelectComponent,
    );
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const labels = () =>
      [...element.querySelectorAll('.choice-label')].map((label) =>
        label.textContent?.trim(),
      );
    return { fixture, element, labels, chooser: fixture.componentInstance };
  }

  it('offers the current tools of the method, the archived ones in a tab', async () => {
    const { fixture, element, labels, chooser } = await render({
      multiple: true,
      showFinished: true,
      preparationId: 'v60',
      selectedValues: ['metal'],
    });

    expect(
      element
        .querySelector('[role="heading"][aria-level="1"]')
        ?.textContent?.trim(),
    ).toBe(en.BREW.PLACE_HOLDER.BREW_DATA_PREPARATION_METHOD_TOOL);
    expect(element.querySelectorAll('ion-segment-button').length).toBe(2);
    expect(labels()).toEqual(['Paper filter', 'Metal filter']);
    expect(chooser.multipleSelection()).toEqual({ metal: true });

    chooser.segment.set('archive');
    await fixture.whenStable();
    expect(labels()).toEqual(['Cloth filter']);
  });

  it('leaves the archive tab out unless asked for', async () => {
    const { element } = await render({
      multiple: true,
      preparationId: 'v60',
    });

    expect(element.querySelectorAll('ion-segment-button').length).toBe(1);
  });

  it('narrows each tab by its own search', async () => {
    const { fixture, labels, chooser } = await render({
      multiple: true,
      showFinished: true,
      preparationId: 'v60',
    });

    chooser.openSearch.set('METAL');
    await fixture.whenStable();
    expect(labels()).toEqual(['Metal filter']);

    chooser.segment.set('archive');
    await fixture.whenStable();
    expect(labels()).toEqual(['Cloth filter']);
    chooser.archiveSearch.set('paper');
    await fixture.whenStable();
    expect(labels()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain(en.NO_ENTRIES_FOUND);
  });

  it('returns the ticked tools in the order of the tools, not of the taps', async () => {
    const { chooser } = await render({
      multiple: true,
      showFinished: true,
      preparationId: 'v60',
      selectedValues: ['gone'],
    });

    chooser.tick('metal', true);
    chooser.tick('paper', true);
    chooser.tick('cloth', true);
    chooser.tick('paper', false);
    chooser.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        selected_values: ['cloth', 'metal'],
        selected_text: 'Cloth filter, Metal filter',
      },
      undefined,
      PreparationToolModalSelectComponent.COMPONENT_ID,
    );
  });

  it('offers the tools of several methods, in the order asked for', async () => {
    const { labels, chooser } = await render({
      multiple: true,
      preparationIds: ['jebena', 'gone', 'v60'],
      selectedValues: ['pot', 'paper'],
    });

    expect(labels()).toEqual(['Pot', 'Paper filter', 'Metal filter']);
    chooser.choose();
    expect(dismiss.calls.mostRecent().args[0]).toEqual({
      selected_values: ['pot', 'paper'],
      selected_text: 'Pot, Paper filter',
    });
  });

  it('chooses one tool, and stays open while none is chosen', async () => {
    const { element, chooser } = await render({
      multiple: false,
      preparationId: 'v60',
    });

    expect(element.querySelectorAll('ion-radio').length).toBe(2);
    chooser.choose();
    expect(dismiss).not.toHaveBeenCalled();

    chooser.radioSelection.set('paper');
    chooser.choose();
    expect(dismiss.calls.mostRecent().args[0]).toEqual({
      selected_values: ['paper'],
      selected_text: 'Paper filter',
    });
  });

  it('shows no tools for a method that is no longer stored, and follows the store', async () => {
    const { fixture, element, labels } = await render({
      multiple: true,
      preparationId: 'v60',
    });
    entries.set([JEBENA]);
    await fixture.whenStable();

    expect(element.querySelector('ion-content')).toBeNull();
    expect(labels()).toEqual([]);
  });

  it('closes without a choice', async () => {
    const { chooser } = await render({ preparationId: 'v60' });

    chooser.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      PreparationToolModalSelectComponent.COMPONENT_ID,
    );
  });
});
