import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';

import {
  LiveCurve,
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

  function show(): void {
    TestBed.configureTestingModule({
      imports: [LiveViewSheetComponent],
      providers: [provideTranslateService()],
    });
    // Plain elements instead of the Ionic components, which would load icons.
    TestBed.overrideComponent(LiveViewSheetComponent, {
      set: { imports: [TranslatePipe], schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(LiveViewSheetComponent);
    fixture.componentRef.setInput('controls', {
      ...controls,
      curves,
      graphOnly: signal(true),
      camera,
    });
    fixture.detectChanges();
  }

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    curves = signal([
      { key: 'weight', name: 'Weight', color: '#111', visible: true },
      { key: 'pressure', name: 'Pressure', color: '#222', visible: false },
    ]);
    camera = signal(undefined);
    toggleCurve = jasmine.createSpy('toggleCurve');
    setGraphOnly = jasmine.createSpy('setGraphOnly');
    toggleCamera = jasmine.createSpy('toggleCamera');
    chooseReference = jasmine.createSpy('chooseReference');
    controls = { toggleCurve, setGraphOnly, toggleCamera, chooseReference };
  });

  it('lists the curves as boxes with a line in their colour', () => {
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
    expect(
      boxes[1].querySelector<HTMLElement>('.sample')?.style.borderColor,
    ).toBe('rgb(34, 34, 34)');

    boxes[1].dispatchEvent(new CustomEvent('ionChange'));
    expect(toggleCurve).toHaveBeenCalledOnceWith('pressure');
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

  it('leaves the curves out while the graph has none', () => {
    curves.set([]);
    show();

    expect(element().querySelector('ion-checkbox')).toBeNull();
  });

  it('closes before the reference graph is chosen', async () => {
    show();
    const modal = document.createElement(
      'ion-modal',
    ) as unknown as HTMLElement & {
      dismiss: jasmine.Spy;
    };
    modal.dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    modal.append(element());
    document.body.append(modal);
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
