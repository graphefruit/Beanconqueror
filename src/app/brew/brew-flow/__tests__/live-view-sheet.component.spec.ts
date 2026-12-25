import { NgTemplateOutlet } from '@angular/common';
import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import type { LiveCurve } from '../../../../components/brews/brew-brewing-graph/live-series-state';
import { SheetHeadComponent } from '../../../../components/ui/sheet-head/sheet-head.component';
import {
  LiveViewControls,
  LiveViewSheetComponent,
} from '../live-view-sheet.component';

describe('LiveViewSheetComponent', () => {
  let fixture: ComponentFixture<LiveViewSheetComponent>;
  let controls: Pick<
    LiveViewControls,
    'toggleCurve' | 'setGraphOnly' | 'toggleCamera' | 'chooseReference'
  >;
  let toggleCurve: jasmine.Spy;
  let setGraphOnly: jasmine.Spy;
  let toggleCamera: jasmine.Spy;
  let chooseReference: jasmine.Spy;
  let curves: ReturnType<typeof signal<readonly LiveCurve[]>>;
  let camera: ReturnType<typeof signal<boolean | undefined>>;

  function show(extra: Partial<LiveViewControls> = {}): void {
    TestBed.configureTestingModule({
      imports: [LiveViewSheetComponent],
      providers: [provideTranslateService()],
    });
    // Plain elements instead of the Ionic components, which would load icons.
    TestBed.overrideComponent(LiveViewSheetComponent, {
      set: {
        imports: [TranslatePipe, SheetHeadComponent, NgTemplateOutlet],
        schemas: [CUSTOM_ELEMENTS_SCHEMA],
      },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { CLOSE: 'Close', 'LIVE.VIEW': 'View' });
    translate.use('en');
    fixture = TestBed.createComponent(LiveViewSheetComponent);
    fixture.componentRef.setInput('controls', {
      ...controls,
      curves,
      graphOnly: signal(true),
      camera,
      ...extra,
    });
    fixture.detectChanges();
  }

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;

  /** Puts the sheet in a modal like the one that opens it. */
  function inModal(): HTMLElement & { dismiss: jasmine.Spy } {
    const modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    modal.append(element());
    document.body.append(modal);
    return modal;
  }

  beforeEach(() => {
    curves = signal([
      {
        key: 'weight',
        name: 'Weight',
        color: '#111',
        visible: true,
        custom: false,
      },
      {
        key: 'pressure',
        name: 'Pressure',
        color: '#222',
        visible: false,
        custom: false,
      },
    ]);
    camera = signal(undefined);
    toggleCurve = jasmine.createSpy('toggleCurve');
    setGraphOnly = jasmine.createSpy('setGraphOnly');
    toggleCamera = jasmine.createSpy('toggleCamera');
    chooseReference = jasmine.createSpy('chooseReference');
    controls = { toggleCurve, setGraphOnly, toggleCamera, chooseReference };
  });

  it('heads the sheet with its title as a heading and closes it with "✕"', async () => {
    show();
    const modal = inModal();
    try {
      expect(element().querySelector('h1')?.textContent).toBe('View');
      element()
        .querySelector<HTMLButtonElement>('button[aria-label="Close"]')
        ?.click();
      await fixture.whenStable();

      expect(modal.dismiss).toHaveBeenCalled();
    } finally {
      modal.remove();
    }
  });

  it('lists the curves as boxes with a line in their colour after the name', () => {
    show();
    const boxes = Array.from(
      element().querySelectorAll<HTMLElement & { checked: boolean }>(
        'ion-checkbox',
      ),
    );

    expect(boxes.map((box) => box.textContent?.trim())).toEqual([
      'Weight',
      'Pressure',
    ]);
    expect(boxes.map((box) => box.checked)).toEqual([true, false]);
    const sample = boxes[1].nextElementSibling as HTMLElement | null;
    expect(sample?.classList).toContain('sample');
    expect(sample?.style.borderColor).toBe('rgb(34, 34, 34)');

    boxes[1].dispatchEvent(new CustomEvent('ionChange'));
    expect(toggleCurve).toHaveBeenCalledOnceWith('pressure');
  });

  describe('in a brew that is built anew', () => {
    const values = () =>
      Array.from(element().querySelectorAll('dl > div')).map((value) =>
        value.textContent?.replace(/\s+/g, ' ').trim(),
      );

    it('has a switch for each curve, behind the line in its colour', () => {
      show({ inBrew: true });
      expect(element().querySelector('ion-checkbox')).toBeNull();
      const switches = Array.from(
        element().querySelectorAll<HTMLElement & { checked: boolean }>(
          'ion-toggle[data-curve]',
        ),
      );
      expect(switches.map((one) => one.textContent?.trim())).toEqual([
        'Weight',
        'Pressure',
      ]);
      expect(switches.map((one) => one.checked)).toEqual([true, false]);
      expect(switches[1].nextElementSibling?.slot).toBe('start');

      switches[1].dispatchEvent(new CustomEvent('ionChange'));
      expect(toggleCurve).toHaveBeenCalledOnceWith('pressure');
    });

    it('has on top what the live view leaves out, as it is at the moment', () => {
      const more = signal([
        { name: 'Average flow', text: '1.32', unit: 'g/s' },
        { name: 'Coffee brew time', text: '0:18', unit: '' },
      ]);
      show({ inBrew: true, more });
      expect(values()).toEqual([
        'Average flow 1.32 g/s',
        'Coffee brew time 0:18',
      ]);

      more.set([]);
      fixture.detectChanges();
      expect(element().querySelector('dl')).toBeNull();
    });
  });

  it('switches "Graph only"', () => {
    show();
    const toggle = element().querySelector<HTMLElement & { checked: boolean }>(
      '[data-setting=graphOnly]',
    );
    expect(toggle?.checked).toBeTrue();

    toggle?.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: false } }),
    );
    expect(setGraphOnly).toHaveBeenCalledOnceWith(false);
  });

  it('offers the camera only where it is there', () => {
    show();
    expect(element().querySelector('[data-setting=camera]')).toBeNull();
  });

  it('switches the camera', () => {
    camera.set(false);
    show();
    element()
      .querySelector('[data-setting=camera]')
      ?.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );

    expect(toggleCamera).toHaveBeenCalled();
  });

  it('groups "Graph only", the reference graph and the camera on cards of their own, the camera last', () => {
    camera.set(false);
    show();
    const cards = Array.from(
      element().querySelectorAll('ion-list:not(:has([data-curve]))'),
    ).map((card) =>
      Array.from(card.querySelectorAll<HTMLElement>('[data-setting]')).map(
        (row) => row.dataset['setting'],
      ),
    );

    expect(cards).toEqual([['graphOnly'], ['reference'], ['camera']]);
  });

  it('lists the reference curve first with what is chosen, where asked to', () => {
    show({ reference: signal('None'), referenceFirst: true });
    const settings = Array.from(
      element().querySelectorAll<HTMLElement>('[data-curve], [data-setting]'),
    ).map((row) => row.dataset.setting ?? 'curve');

    expect(settings[0]).toBe('reference');
    expect(
      element().querySelector('[data-setting=reference] .value')?.textContent,
    ).toContain('None');
  });

  it('leaves the curves out while the graph has none', () => {
    curves.set([]);
    show();

    expect(element().querySelector('ion-checkbox')).toBeNull();
  });

  it('closes before the reference graph is chosen', async () => {
    show();
    const modal = inModal();
    try {
      element().querySelector<HTMLElement>('[data-setting=reference]')?.click();
      await fixture.whenStable();

      expect(modal.dismiss).toHaveBeenCalled();
      expect(chooseReference).toHaveBeenCalled();
    } finally {
      modal.remove();
    }
  });
});
