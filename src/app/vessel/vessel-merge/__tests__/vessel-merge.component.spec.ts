import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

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
  const buttons = () => [
    ...element().querySelectorAll<HTMLElement & { disabled?: boolean }>(
      'ion-footer ion-button',
    ),
  ];
  const nextButton = () => buttons()[buttons().length - 1];

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function show(target?: string): Promise<void> {
    fixture = TestBed.createComponent(VesselMergeComponent);
    fixture.componentRef.setInput('target', target);
    modal.append(element());
    await render();
  }

  async function next(): Promise<void> {
    nextButton().click();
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
      imports: [TranslateModule.forRoot()],
      providers: [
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
      MILL_MERGE_STEP: 'Step {{step}} of 3',
      'VESSEL.MERGE_Q_SOURCES': 'Which go into {{name}}?',
      'VESSEL.MERGE_PREVIEW_BREWS_OTHER':
        '{{count}} brews of {{source}} get {{name}}.',
      'VESSEL.MERGE_PREVIEW_BREWS_ONE': '1 brew of {{source}} gets {{name}}.',
      'VESSEL.MERGE_PREVIEW_SOURCE': '{{source}} is archived.',
    });
    translate.use('en');
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    document.body.append(modal);
  });

  afterEach(() => modal.remove());

  it('starts with the vessel it was opened from as the one that stays', async () => {
    await show('kept');

    expect(text('.question')).toBe('Step 1 of 3 VESSEL.MERGE_Q_TARGET');
    expect(labels('ion-radio')).toEqual(['Carafe', 'Crafe', 'Cup']);
    expect(
      (
        element().querySelector('ion-radio-group') as HTMLElement & {
          value?: string;
        }
      ).value,
    ).toBe('kept');
    expect(nextButton().disabled).toBeFalse();
  });

  it('cannot go on without a vessel that stays', async () => {
    await show();

    expect(nextButton().disabled).toBeTrue();
  });

  it('lists the others, archived ones with brews apart, without those being deleted', async () => {
    hidden.set(new Set(['cup']));
    await show('kept');
    await next();

    expect(text('.question')).toBe('Step 2 of 3 Which go into Carafe?');
    expect(labels('ion-checkbox')).toEqual(['Crafe', 'Old jug']);
    expect(text('h3.bq-section-title')).toBe('ARCHIVED');
    expect(nextButton().disabled).toBeTrue();
  });

  it('shows what merging writes and merges after the backup', async () => {
    await show('kept');
    await next();
    await tick(0);
    await next();

    expect(
      [...element().querySelectorAll('.preview li')].map((li) =>
        li.textContent?.trim(),
      ),
    ).toEqual(['3 brews of Crafe get Carafe.', 'Crafe is archived.']);

    await next();

    expect(merge).toHaveBeenCalledWith('kept', ['typo']);
    expect(modal.dismiss).toHaveBeenCalledWith('kept', MERGED_ROLE);
  });

  it('stays open and says why when the backup failed', async () => {
    merge.and.resolveTo('backup');
    await show('kept');
    await next();
    await tick(0);
    await next();
    await next();

    expect(modal.dismiss).not.toHaveBeenCalled();
    expect(text('[role="alert"]')).toBe('MILL_MERGE_BACKUP_FAILED');
    expect(nextButton().textContent?.trim()).toBe('MILL_MERGE_RETRY');
  });

  it('starts again when another vessel is chosen to stay', async () => {
    await show('kept');
    await next();
    await tick(0);
    element()
      .querySelector('ion-footer ion-button')
      ?.dispatchEvent(new Event('click'));
    await render();
    element()
      .querySelector('ion-radio-group')
      ?.dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'cup' } }),
      );
    await render();
    await next();

    expect(labels('ion-checkbox')).toEqual(['Carafe', 'Crafe', 'Old jug']);
    expect(nextButton().disabled).toBeTrue();
  });

  it('says when merging failed, and going back clears it', async () => {
    merge.and.resolveTo('failed');
    await show('kept');
    await next();
    await tick(0);
    await next();
    await next();

    expect(text('[role="alert"]')).toBe('VESSEL.MERGE_FAILED');
    element()
      .querySelector('ion-footer ion-button')
      ?.dispatchEvent(new Event('click'));
    await render();
    expect(element().querySelector('[role="alert"]')).toBeNull();
  });

  it('previews each vessel by its brews and leaves out one ticked off again', async () => {
    await show('kept');
    await next();
    // Crafe, Cup, Old jug.
    await tick(0);
    await tick(1);
    await tick(2);
    await tick(0, false);
    await next();

    expect(
      [...element().querySelectorAll('.preview li')].map((li) =>
        li.textContent?.trim(),
      ),
    ).toEqual([
      'Cup is archived.',
      '1 brew of Old jug gets Carafe.',
      'Old jug is archived.',
    ]);

    await next();
    expect(merge).toHaveBeenCalledWith('kept', ['cup', 'old']);
  });

  it('keeps the ticks when the same vessel is chosen again', async () => {
    await show('kept');
    await next();
    await tick(0);
    element()
      .querySelector('ion-footer ion-button')
      ?.dispatchEvent(new Event('click'));
    await render();
    element()
      .querySelector('ion-radio-group')
      ?.dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'kept' } }),
      );
    await render();
    await next();

    expect(nextButton().disabled).toBeFalse();
  });

  it('closes without merging', async () => {
    await show('kept');
    element()
      .querySelector('ion-header ion-button')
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

    const question = element().querySelector<HTMLElement>('.question');
    expect(question?.tabIndex).toBe(-1);
    element()
      .querySelector('ion-header ion-button')
      ?.dispatchEvent(new Event('click'));
    await render();
    expect(modal.dismiss).not.toHaveBeenCalled();
    element().remove();
  });
});
