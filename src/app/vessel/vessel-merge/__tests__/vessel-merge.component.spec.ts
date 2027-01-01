import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Vessel } from '../../../../classes/vessel/vessel';
import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { VesselActionRunner } from '../../../../stores/vessels/vessel-action-runner';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { MERGED_ROLE, VesselMergeComponent } from '../vessel-merge.component';

function vessel(
  uuid: string,
  name: string,
  fields: Partial<IVessel> = {},
): DeepReadonly<IVessel> {
  const entry = Object.assign(new Vessel(), { name, weight: 238 }, fields);
  entry.config.uuid = uuid;
  return JSON.parse(JSON.stringify(entry)) as IVessel;
}

describe('VesselMergeComponent', () => {
  const entries = signal<readonly DeepReadonly<IVessel>[]>([]);
  const hidden = signal<ReadonlySet<string>>(new Set());
  let fixture: ComponentFixture<VesselMergeComponent>;
  let modal: HTMLElement & { dismiss: jasmine.Spy };
  let merge: jasmine.Spy<VesselActionRunner['merge']>;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    element().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const goButton = () =>
    element().querySelector<HTMLButtonElement>('ion-footer ion-button');

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function show(target = 'kept'): Promise<void> {
    fixture = TestBed.createComponent(VesselMergeComponent);
    fixture.componentRef.setInput('target', target);
    modal.append(element());
    await render();
  }

  async function go(): Promise<void> {
    goButton().click();
    await render();
  }

  function labels(selector: string): string[] {
    return [...element().querySelectorAll(selector)].map(
      (one) => one.querySelector('.label')?.textContent?.trim() ?? '',
    );
  }

  async function tick(index: number, checked = true): Promise<void> {
    element()
      .querySelectorAll('ion-checkbox')
      [index].dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked } }),
      );
    await render();
  }

  beforeEach(() => {
    entries.set([
      vessel('kept', 'Carafe'),
      vessel('typo', 'Crafe'),
      vessel('cup', 'Cup', { weight: 120 }),
      vessel('old', 'Old jug', { finished: true }),
      // Archived without brews: merged before, nothing to merge.
      vessel('merged', 'Merged', { finished: true }),
    ]);
    hidden.set(new Set());
    merge = jasmine.createSpy('merge').and.resolveTo('merged');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: VesselStore, useValue: { entries } },
        { provide: VesselActionRunner, useValue: { hidden, merge } },
        {
          provide: BrewUsageStore,
          useValue: {
            byVessel: signal(
              new Map([
                ['kept', { brews: 2 }],
                ['typo', { brews: 3 }],
                ['old', { brews: 1 }],
              ]),
            ),
          },
        },
      ],
    });
    TestBed.overrideComponent(VesselMergeComponent, {
      set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_CARD_SAY_ARCHIVED: 'archived',
      'VESSEL.MERGE_Q_SOURCES': 'Which go into {{name}}?',
      'VESSEL.MERGE_PREVIEW_BREWS_OTHER': '{{count}} brews get {{name}}.',
      'VESSEL.MERGE_PREVIEW_BREWS_ONE': '1 brew gets {{name}}.',
    });
    translate.use('en');
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    document.body.append(modal);
  });

  afterEach(() => modal.remove());

  it('is one sheet: the vessel it was opened from stays, the others are ticked', async () => {
    await show();

    expect(text('app-sheet-head .into')).toMatch(/^Carafe · 238\s?g$/);
    expect(text('.question')).toBe('Which go into Carafe?');
    expect(labels('ion-checkbox')).toEqual(['Crafe', 'Cup', 'Old jug']);
    expect(element().querySelector('ion-radio-group')).toBeNull();
    expect(goButton().disabled).toBeTrue();
    expect(text('[role="status"]')).toBe('');
  });

  it('names the group of boxes by its question', async () => {
    await show();

    const group = element().querySelector('[role="group"]');
    const question = element().querySelector('.question');
    expect(group?.getAttribute('aria-labelledby')).toBe(question?.id);
    expect(question?.id).toBeTruthy();
  });

  it('says archived vessels in their line and leaves out those being deleted', async () => {
    hidden.set(new Set(['cup']));
    await show();

    expect(labels('ion-checkbox')).toEqual(['Crafe', 'Old jug']);
    expect(text('ion-item:last-of-type .hint')).toMatch(/ · archived$/);
    expect(text('ion-item:first-of-type .hint')).not.toContain('archived');
  });

  it('counts the brews that get the vessel as boxes are ticked', async () => {
    await show();
    await tick(0);
    expect(text('[role="status"]')).toBe('3 brews get Carafe.');

    await tick(2);
    expect(text('[role="status"]')).toBe('4 brews get Carafe.');

    await tick(0, false);
    expect(text('[role="status"]')).toBe('1 brew gets Carafe.');
    expect(goButton().disabled).toBeFalse();
  });

  it('merges the ticked vessels after the backup and closes', async () => {
    await show();
    await tick(1);
    await tick(2);
    await go();

    expect(merge).toHaveBeenCalledOnceWith('kept', ['cup', 'old']);
    expect(modal.dismiss).toHaveBeenCalledWith('kept', MERGED_ROLE);
  });

  it('does nothing without a tick', async () => {
    await show();
    await go();

    expect(merge).not.toHaveBeenCalled();
  });

  it('stays open and says why when the backup failed', async () => {
    merge.and.resolveTo('backup');
    await show();
    await tick(0);
    await go();

    expect(modal.dismiss).not.toHaveBeenCalled();
    expect(text('[role="alert"]')).toBe('MILL_MERGE_BACKUP_FAILED');
    expect(goButton().textContent?.trim()).toBe('MILL_MERGE_RETRY');
  });

  it('says when merging failed, and trying again clears it', async () => {
    merge.and.resolveTo('failed');
    await show();
    await tick(0);
    await go();
    expect(text('[role="alert"]')).toBe('VESSEL.MERGE_FAILED');

    merge.and.resolveTo('merged');
    await go();
    expect(element().querySelector('[role="alert"]')).toBeNull();
    expect(modal.dismiss).toHaveBeenCalledWith('kept', MERGED_ROLE);
  });

  it('keeps one height from the first tick to a failure, whatever the name', async () => {
    const LONG = 'The glass carafe with the curved handle from the living room';
    entries.update(([, ...others]) => [vessel('kept', LONG), ...others]);
    let finish: (result: 'failed') => void = () => undefined;
    merge.and.returnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    modal.style.cssText = 'display: block; position: static; width: 200px';
    await show();
    const room = () => {
      const list = element().querySelector('ion-list');
      const last = list.parentElement.lastElementChild;
      return (
        last.getBoundingClientRect().bottom -
        list.getBoundingClientRect().bottom
      );
    };
    const heights = [room()];
    await tick(0);
    heights.push(room());
    goButton().click();
    fixture.detectChanges();
    heights.push(room());
    finish('failed');
    await render();
    heights.push(room());

    expect(text('[role="alert"]')).toBe('VESSEL.MERGE_FAILED');
    expect(heights[0]).toBeGreaterThan(40);
    expect(new Set(heights).size).withContext(heights.join()).toBe(1);
  });

  it('counts again once the boxes change after a failure', async () => {
    merge.and.resolveTo('failed');
    await show();
    await tick(0);
    await go();
    // The reason stands where the count was.
    expect(text('[role="status"]')).toBe('');

    await tick(2);

    expect(element().querySelector('[role="alert"]')).toBeNull();
    expect(text('[role="status"]')).toBe('4 brews get Carafe.');
    expect(goButton().textContent?.trim()).toBe('VESSEL.MERGE_GO');
  });

  it('says the backup is being made while merging', async () => {
    let finish: (result: 'merged') => void = () => undefined;
    merge.and.returnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await show();
    await tick(0);
    goButton().click();
    fixture.detectChanges();

    expect(text('[role="status"]')).toBe('MILL_MERGE_BUSY');
    expect(
      element().querySelector('[role="status"] app-busy-mark'),
    ).not.toBeNull();
    expect(goButton().disabled).toBeTrue();
    expect(element().querySelector('app-sheet-head button.close')).toBeNull();
    finish('merged');
    await render();
  });

  it('cannot be closed while merging, so the outcome is always told', async () => {
    let finish: (result: 'failed') => void = () => undefined;
    merge.and.returnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const dialog = modal as unknown as HTMLIonModalElement;
    await show();
    await tick(0);
    goButton().click();
    fixture.detectChanges();

    expect(dialog.canDismiss).toBeFalse();
    expect(dialog.backdropDismiss).toBeFalse();
    element()
      .querySelector('app-sheet-head button.close')
      ?.dispatchEvent(new Event('click'));
    await fixture.whenStable();
    expect(modal.dismiss).not.toHaveBeenCalled();

    finish('failed');
    await render();
    expect(dialog.canDismiss).toBeTrue();
    expect(dialog.backdropDismiss).toBeTrue();
    expect(text('[role="alert"]')).toBe('VESSEL.MERGE_FAILED');
  });

  it('reads the backup note as the description of the merge button', async () => {
    await show();

    // Ionic hands it on to the button inside its shadow root.
    const said = (attribute: string) =>
      goButton().getAttribute(attribute) ??
      goButton().shadowRoot?.querySelector('button')?.getAttribute(attribute);
    expect(said('aria-description')).toBe('VESSEL.MERGE_NOTE');
    expect(
      element()
        .querySelector('ion-footer app-button-hint.lead')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
  });

  it('lets the name and the note roll with the list at large text, so that it has room', async () => {
    try {
      document.documentElement.style.fontSize = '200%';
      refreshTextScale(document);
      await show();

      expect(text('ion-content .into')).toMatch(/^Carafe · 238\s?g$/);
      expect(element().querySelector('app-sheet-head .into')).toBeNull();
      expect(text('ion-content .note')).toBe('VESSEL.MERGE_NOTE');
      expect(text('ion-footer')).toBe('VESSEL.MERGE_GO');
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('closes without merging', async () => {
    await show();
    element()
      .querySelector('app-sheet-head button.close')
      ?.dispatchEvent(new Event('click'));
    await render();

    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    expect(merge).not.toHaveBeenCalled();
  });

  it('works outside a dialog, where closing has nothing to dismiss', async () => {
    fixture = TestBed.createComponent(VesselMergeComponent);
    fixture.componentRef.setInput('target', 'kept');
    document.body.append(element());
    await render();

    expect(element().querySelector<HTMLElement>('h1')?.tabIndex).toBe(-1);
    element()
      .querySelector('app-sheet-head button.close')
      ?.dispatchEvent(new Event('click'));
    await render();
    expect(modal.dismiss).not.toHaveBeenCalled();
    element().remove();
  });
});
