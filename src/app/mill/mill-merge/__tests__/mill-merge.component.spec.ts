import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill, IMillBurr } from '../../../../interfaces/mill/iMill';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { MillActionRunner } from '../../../../stores/mills/mill-action-runner';
import { MillStore } from '../../../../stores/mills/mill.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { MERGED_ROLE, MillMergeComponent } from '../mill-merge.component';

function mill(
  uuid: string,
  name: string,
  fields: Partial<IMill> = {},
): DeepReadonly<IMill> {
  const entry = new Mill();
  entry.name = name;
  entry.config.uuid = uuid;
  entry.config.unix_timestamp = 1_700_000_000;
  return { ...(JSON.parse(JSON.stringify(entry)) as IMill), ...fields };
}

function burr(uuid: string, name: string): IMillBurr {
  return {
    config: { uuid, unix_timestamp: 1_700_000_000 },
    name,
    archived: false,
  };
}

const BREWS = [
  { config: { uuid: 'b1', unix_timestamp: 1_700_000_100 }, mill: 'df64' },
  {
    config: { uuid: 'b2', unix_timestamp: 1_700_000_200 },
    mill: 'ssp',
    grind_size: '24',
  },
  {
    config: { uuid: 'b3', unix_timestamp: 1_700_000_300 },
    mill: 'ssp',
    grind_size: '90',
  },
];

describe('MillMergeComponent', () => {
  const entries = signal<readonly DeepReadonly<IMill>[]>([]);
  const hidden = signal<ReadonlySet<string>>(new Set());
  let fixture: ComponentFixture<MillMergeComponent>;
  let modal: HTMLElement & { dismiss: jasmine.Spy };
  let merge: jasmine.Spy<MillActionRunner['merge']>;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    element().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const buttons = () => [
    ...element().querySelectorAll<HTMLElement>('ion-footer ion-button'),
  ];
  const nextButton = () => buttons()[buttons().length - 1];

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function show(target?: string): Promise<void> {
    fixture = TestBed.createComponent(MillMergeComponent);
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
      mill('df64', 'DF64 Gen 2', {
        grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40 },
      }),
      mill('ssp', 'DF64 SSP'),
      mill('niche', 'Niche'),
      mill('old', 'Old grinder', { finished: true }),
      // Merged before: archived, its uuid is burrs of a current grinder.
      mill('gone', 'Gone', { finished: true }),
      mill('ek', 'EK43', {
        burrs: [burr('ek', 'Stock'), burr('gone', 'Gone')],
      }),
    ]);
    hidden.set(new Set());
    merge = jasmine.createSpy('merge').and.resolveTo('merged');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: MillStore, useValue: { entries } },
        {
          provide: MillActionRunner,
          useValue: { hidden, merge },
        },
        {
          provide: BrewUsageStore,
          useValue: {
            byMill: signal(
              new Map([
                ['df64', { brews: 1, lastBrew: BREWS[0] }],
                ['ssp', { brews: 2, lastBrew: BREWS[2] }],
              ]),
            ),
            storedBrewsOf: (_owner: string, uuid: string) =>
              BREWS.filter((brew) => brew.mill === uuid),
          },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
      ],
    });
    TestBed.overrideComponent(MillMergeComponent, {
      set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_BURR_BASE_NAME: 'Original',
      MILL_MERGE_STEP: 'Step {{step}} of 3',
      MILL_MERGE_Q_SOURCES: 'Which entries are burrs of {{name}}?',
      MILL_CARD_SAY_BREWS_ONE: '1 brew',
      MILL_CARD_SAY_BREWS_OTHER: '{{count}} brews',
      MILL_MERGE_PREVIEW_BURRS: '{{name}} then has: {{burrs}}.',
      MILL_MERGE_PREVIEW_BURR: '{{name}} ({{brews}})',
      MILL_MERGE_PREVIEW_BREWS_OTHER:
        '{{count}} brews of {{source}} go to {{name}}.',
      MILL_BURR_STAYS_INSTALLED: '{{name}} stay installed.',
      MILL_MERGE_PREVIEW_SOURCE: 'The scale of {{name}} applies.',
      MILL_MERGE_PREVIEW_FIT_ONE:
        '{{count}} grind size of {{source}} does not fit.',
    });
    translate.use('en');
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    document.body.append(modal);
  });

  afterEach(() => modal.remove());

  it('starts with the main grinder chosen where it was opened, and says the step', async () => {
    await show('df64');

    expect(text('.question')).toBe('Step 1 of 3 MILL_MERGE_Q_TARGET');
    expect(labels('ion-radio')).toEqual([
      'DF64 Gen 2',
      'DF64 SSP',
      'EK43',
      'Niche',
    ]);
    expect(
      (
        element().querySelector('ion-radio-group') as HTMLElement & {
          value?: string;
        }
      ).value,
    ).toBe('df64');
    expect(
      (nextButton() as HTMLElement & { disabled?: boolean }).disabled,
    ).toBeFalse();
  });

  it('cannot go on without a main grinder', async () => {
    await show();

    expect(
      (nextButton() as HTMLElement & { disabled?: boolean }).disabled,
    ).toBeTrue();
  });

  it('lists the other grinders, archived ones apart, without those merged or being deleted', async () => {
    hidden.set(new Set(['niche']));
    await show('df64');
    await next();

    expect(text('.question')).toBe(
      'Step 2 of 3 Which entries are burrs of DF64 Gen 2?',
    );
    expect(labels('ion-checkbox')).toEqual(['DF64 SSP', 'EK43', 'Old grinder']);
    expect(text('h3.bq-section-title')).toBe('ARCHIVED');
    // The box comes first, as in the other lists of boxes.
    expect(
      element().querySelector('ion-checkbox')?.getAttribute('justify'),
    ).toBe('start');
    expect(
      (nextButton() as HTMLElement & { disabled?: boolean }).disabled,
    ).toBeTrue();
    // The main grinder has no burrs: its brews so far get a name.
    expect(
      (
        element().querySelector('ion-textarea') as HTMLElement & {
          value?: string;
        }
      ).value,
    ).toBe('Original');
  });

  it('names the burrs after the ticked grinder, and only one that has no burrs', async () => {
    await show('df64');
    await next();
    await tick(0);
    await tick(1);

    const inputs = [
      ...element().querySelectorAll('ion-textarea'),
    ] as (HTMLElement & {
      value?: string;
    })[];
    expect(inputs.map((input) => input.value)).toEqual([
      'Original',
      'DF64 SSP',
    ]);
    expect(
      inputs.map(
        (input) =>
          input.classList.contains('bq-field') &&
          !!(input as Partial<HTMLIonInputElement>).label,
      ),
    ).toEqual([true, true]);
    expect(
      (nextButton() as HTMLElement & { disabled?: boolean }).disabled,
    ).toBeFalse();
  });

  it('shows what merging will write and merges after the backup', async () => {
    await show('df64');
    await next();
    await tick(0);
    element()
      .querySelectorAll('ion-textarea')[1]
      .dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: 'SSP MP' } }),
      );
    await render();
    await next();

    expect(text('.question')).toBe('Step 3 of 3 MILL_MERGE_Q_PREVIEW');
    const preview = [...element().querySelectorAll('.preview li')].map((line) =>
      line.textContent?.trim(),
    );
    expect(preview).toEqual([
      'DF64 Gen 2 then has: Original (1 brew), SSP MP (2 brews).',
      '2 brews of DF64 SSP go to DF64 Gen 2.',
      'The scale of DF64 Gen 2 applies.',
      '1 grind size of DF64 SSP does not fit.',
      'Original stay installed.',
      'MILL_MERGE_PREVIEW_BACK',
    ]);

    await next();

    expect(merge).toHaveBeenCalledOnceWith(
      'df64',
      [{ uuid: 'ssp', name: 'SSP MP' }],
      'Original',
    );
    expect(modal.dismiss).toHaveBeenCalledWith('df64', MERGED_ROLE);
  });

  it('stays with a message when the backup fails, and nothing was written', async () => {
    merge.and.resolveTo('backup');
    await show('df64');
    await next();
    await tick(0);
    await next();
    await next();

    expect(text('[role="alert"]')).toBe('MILL_MERGE_BACKUP_FAILED');
    expect(nextButton().textContent?.trim()).toBe('MILL_MERGE_RETRY');
    expect(modal.dismiss).not.toHaveBeenCalled();
  });

  it('cannot be closed while merging, so the outcome is always told', async () => {
    let finish: (result: 'failed') => void = () => undefined;
    merge.and.returnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const dialog = modal as unknown as HTMLIonModalElement;
    await show('df64');
    await next();
    await tick(0);
    await next();
    nextButton().click();
    fixture.detectChanges();

    const status = element().querySelector('[role="status"]');
    expect(status?.textContent?.trim()).toBe('MILL_MERGE_BUSY');
    expect(status?.querySelector('app-busy-mark')).not.toBeNull();
    expect(
      [
        ...element().querySelectorAll(
          'ion-header ion-button, ion-footer ion-button',
        ),
      ].map((key) => (key as HTMLElement & { disabled?: boolean }).disabled),
    ).toEqual([true, true, true]);
    expect(dialog.canDismiss).toBeFalse();
    expect(dialog.backdropDismiss).toBeFalse();
    element()
      .querySelector('ion-header ion-button')
      ?.dispatchEvent(new Event('click'));
    await fixture.whenStable();
    expect(modal.dismiss).not.toHaveBeenCalled();

    finish('failed');
    await render();
    expect(dialog.canDismiss).toBeTrue();
    expect(dialog.backdropDismiss).toBeTrue();
    expect(text('[role="alert"]')).toBe('MILL_MERGE_FAILED');
    expect(
      (nextButton() as HTMLElement & { disabled?: boolean }).disabled,
    ).toBeFalse();
  });

  it('puts its keys below each other at large text', async () => {
    const direction = () =>
      getComputedStyle(element().querySelector('ion-footer .bq-btnline'))
        .flexDirection;
    await show('df64');
    expect(direction()).toBe('row');

    try {
      document.documentElement.style.fontSize = '200%';
      refreshTextScale(document);
      await render();
      expect(direction()).toBe('column');
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('clears the ticks when another main grinder is chosen', async () => {
    await show('df64');
    await next();
    await tick(0);
    buttons()[0].click();
    await render();
    element()
      .querySelector('ion-radio-group')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'ssp' } }),
      );
    await render();
    await next();

    expect(labels('ion-checkbox')).toEqual([
      'DF64 Gen 2',
      'EK43',
      'Niche',
      'Old grinder',
    ]);
    expect(
      (nextButton() as HTMLElement & { disabled?: boolean }).disabled,
    ).toBeTrue();
  });

  it('puts the focus on the question of each step', async () => {
    const focused: Element[] = [];
    spyOn(HTMLElement.prototype, 'focus').and.callFake(function (
      this: HTMLElement,
    ) {
      focused.push(this);
    });
    await show('df64');
    await next();
    await fixture.whenStable();

    expect(focused.at(-1)).toBe(element().querySelector('.question'));
    expect(text('.question')).toMatch(/^Step 2 of 3/);
  });
});
