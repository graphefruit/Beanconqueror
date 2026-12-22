import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../../../classes/angular/text-scale';
import { BrewFlow } from '../../../../../classes/brew/brewFlow';
import { Settings } from '../../../../../classes/settings/settings';
import { ThemeService } from '../../../../../services/theme/theme.service';
import { UILog } from '../../../../../services/uiLog';
import { UISettingsStorage } from '../../../../../services/uiSettingsStorage';
import { UplotRenderer } from '../../uplot-renderer';
import { BrewGraphViewComponent } from '../brew-graph-view.component';

/** A brew of `seconds` seconds: weight 2 g/s and a pH metric of its own. */
function flow(seconds = 20, withMetric = true): BrewFlow {
  const brew = new BrewFlow();
  for (let s = 0; s <= seconds; s++) {
    const minutes = String(Math.floor(s / 60)).padStart(2, '0');
    const timestamp = `10:${minutes}:${String(s % 60).padStart(2, '0')}.000`;
    brew.weight.push({
      timestamp,
      brew_time: String(s),
      actual_weight: s * 2,
      old_weight: 0,
      actual_smoothed_weight: 0,
      old_smoothed_weight: 0,
      not_mutated_weight: 0,
      calculated_real_flow: 0,
    });
  }
  if (withMetric) {
    brew.customMetrics = {
      ph: [
        { timestamp: '10:00:00.000', brew_time: '0', value: 6.5 },
        { timestamp: '10:00:10.000', brew_time: '10', value: 6.1 },
      ],
    };
    brew.customAxes = [
      {
        key: 'ph',
        name: 'pH',
        unit: 'pH',
        colorLight: '#123456',
        colorDark: '#abcdef',
      },
    ];
  }
  return brew;
}

@Component({
  // The old graph ground of the dark theme, which the view must not paint.
  template: `<div
    style="--ion-color-graph-background: #222428; --ion-header-background-color: #ead9c4"
    [style.width.px]="320"
    [style.height.px]="480"
  >
    <app-brew-graph-view
      [flow]="flow()"
      [reference]="reference()"
      [interactive]="interactive()"
      [(values)]="values"
      (valuesHidden)="hidden = hidden + 1"
    />
  </div>`,
  imports: [BrewGraphViewComponent],
})
class HostComponent {
  public readonly flow = signal<BrewFlow | null>(flow());
  public readonly reference = signal<BrewFlow | null>(null);
  public readonly interactive = signal(true);
  public readonly values = signal(true);
  public hidden = 0;
}

describe('BrewGraphViewComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let dark: ReturnType<typeof signal<boolean>>;
  let logError: jasmine.Spy;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function chart(): HTMLElement {
    return element().querySelector('app-brew-graph-view [role="img"]');
  }

  function drawn(): HTMLCanvasElement | null {
    return chart().querySelector('.uplot canvas');
  }

  function curves(): {
    key: string;
    name: string;
    color: string;
    visible: boolean;
  }[] {
    return view()
      .curves()
      .map(({ key, name, color, visible }) => ({ key, name, color, visible }));
  }

  function texts(selector: string): string[] {
    return [...element().querySelectorAll(selector)].map((each) =>
      each.textContent.replace(/\s+/g, ' ').trim(),
    );
  }

  function valueText(): (t: number) => string {
    return (
      view() as unknown as { valueText: () => (t: number) => string }
    ).valueText();
  }

  /** Ionic hands the name of a button on to the button in its shadow root. */
  function nameOf(button: HTMLElement): string | null {
    return (
      button.getAttribute('aria-label') ??
      button.shadowRoot?.querySelector('button')?.getAttribute('aria-label') ??
      null
    );
  }

  function cursor(): number {
    return (view() as unknown as { cursor: () => number }).cursor();
  }

  function range(): HTMLElement {
    return element().querySelector('ion-range');
  }

  function view(): BrewGraphViewComponent {
    return fixture.debugElement.children[0].children[0]
      .componentInstance as BrewGraphViewComponent;
  }

  /** Lets observers, effects, the chart library and a frame run. */
  async function settle(rounds = 4): Promise<void> {
    for (let i = 0; i < rounds; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }

  /** Settles until `done` holds; the first load of uPlot may take a moment. */
  async function until(done: () => boolean): Promise<void> {
    for (let i = 0; i < 20 && !done(); i++) {
      await settle(2);
    }
  }

  function create(setup?: (host: HostComponent) => void): void {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    setup?.(host);
    document.body.appendChild(element());
  }

  beforeEach(() => {
    dark = signal(false);
    logError = jasmine.createSpy('error');
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService(),
        { provide: ThemeService, useValue: { dark } },
        { provide: UILog, useValue: { error: logError } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
      ],
    });
  });

  afterEach(() => {
    element().remove();
    fixture.destroy();
  });

  it('draws the brew in a named picture', async () => {
    create();
    await until(() => !!drawn());

    expect(drawn()).not.toBeNull();
    expect(chart().getAttribute('aria-label')).toContain(
      'A11Y.FLOW_PROFILE_GRAPH. BREW_FLOW_WEIGHT (g):',
    );
    expect(chart().querySelector('.uplot').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(element().querySelector('ion-chip')).toBeNull();
  });

  it('draws the reference underneath the brew', async () => {
    const setReferences = spyOn(
      UplotRenderer.prototype,
      'setReferences',
    ).and.callThrough();
    const setSeries = spyOn(
      UplotRenderer.prototype,
      'setSeries',
    ).and.callThrough();
    create((h) => h.reference.set(flow(30, false)));
    await until(() => !!drawn());

    expect(setReferences).toHaveBeenCalledWith(jasmine.anything());
    const defs = setSeries.calls.mostRecent().args[0];
    expect(defs.map((d) => `${d.kind}:${d.id}`)).toEqual([
      'live:weight',
      'live:custom:ph',
      'reference:weight',
    ]);
    // The slider reaches the end of the longer reference too.
    expect((range() as HTMLElement & { max: number }).max).toBe(30);
  });

  it('offers each series with data as a curve, its own metrics included, in the series colour', async () => {
    create();
    await settle();

    expect(curves()).toEqual([
      {
        key: 'weight',
        name: 'BREW_FLOW_WEIGHT',
        color: jasmine.any(String),
        visible: true,
      },
      { key: 'custom:ph', name: 'pH', color: '#123456', visible: true },
    ]);
    expect(view().curves()[1].custom).toBeTrue();
  });

  it('hides a series and its reference twin, and shows them again', async () => {
    const setVisible = spyOn(
      UplotRenderer.prototype,
      'setVisible',
    ).and.callThrough();
    create((h) => h.reference.set(flow(30, false)));
    await until(() => !!drawn());
    setVisible.calls.reset();

    view().toggleCurve('weight');
    await settle();

    expect(setVisible).toHaveBeenCalledWith('weight', false);
    expect(curves()[0].visible).toBeFalse();
    expect(chart().getAttribute('aria-label')).not.toContain(
      'BREW_FLOW_WEIGHT',
    );

    view().toggleCurve('weight');
    await settle();
    expect(setVisible).toHaveBeenCalledWith('weight', true);
  });

  it('starts a metric hidden when its axis asks for it', async () => {
    const brew = flow();
    brew.customAxes[0].hiddenDefault = true;
    create((h) => h.flow.set(brew));
    await settle();

    expect(curves()[1].visible).toBeFalse();
  });

  it('shows the values at the cursor with the slider and says them', async () => {
    const setCursor = spyOn(
      UplotRenderer.prototype,
      'setCursor',
    ).and.callThrough();
    create();
    await until(() => !!drawn());

    // The values start at the end of the brew.
    expect(texts('.time')).toEqual(['0:20.0']);
    const slider = range() as HTMLElement & { max: number; step: number };
    expect(slider.max).toBe(20);
    expect(slider.step).toBe(0.1);
    slider.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: 10 } }),
    );
    await settle();

    expect(setCursor).toHaveBeenCalledWith(10);
    expect(texts('.time')).toEqual(['0:10.0']);
    expect(texts('.list li')).toEqual(['BREW_FLOW_WEIGHT 20.0 g', 'pH 6.1 pH']);
    expect(valueText()(10)).toBe(
      '10.0 s, BREW_FLOW_WEIGHT: 20.0 g, pH: 6.1 pH',
    );

    view().toggleCurve('custom:ph');
    await settle();
    expect(valueText()(10)).toBe('10.0 s, BREW_FLOW_WEIGHT: 20.0 g');
    expect(texts('.list li')).toEqual(['BREW_FLOW_WEIGHT 20.0 g']);
  });

  it('names the value of the reference next to that of the brew', async () => {
    create((h) => h.reference.set(flow(30, false)));
    await until(() => !!drawn());

    expect(texts('.list li')[0]).toBe(
      'BREW_FLOW_WEIGHT 40.0 g GRAPH_VALUES_REFERENCE 40.0 g',
    );
    expect(
      element().querySelector('.reference .visually-hidden'),
    ).not.toBeNull();
  });

  it('gives screen readers the values of the shown lines as a table after the picture', async () => {
    create();
    await until(() => !!drawn());

    const table = element().querySelector('table');
    expect(table?.classList).toContain('visually-hidden');
    expect(table?.querySelector('caption')?.textContent).toBe(
      'GRAPH_VALUE_TABLE_SECOND',
    );
    expect(
      [...(table?.querySelectorAll('thead th') ?? [])].map((th) =>
        th.textContent?.trim(),
      ),
    ).toEqual(['GRAPH_VALUE_TABLE_TIME', 'BREW_FLOW_WEIGHT', 'pH']);
    expect(table?.querySelectorAll('tbody tr').length).toBe(21);
  });

  it('steps the cursor back and forward by a second, within the brew', async () => {
    create();
    await until(() => !!drawn());
    const [back, forward] = [
      ...element().querySelectorAll<HTMLElement>('.slider ion-button'),
    ];
    expect(nameOf(back)).toBe('GRAPH_CURSOR_BACK_ONE');
    expect(nameOf(forward)).toBe('GRAPH_CURSOR_FORWARD_ONE');
    forward.click();
    await settle();
    expect(cursor()).toBe(20);
    back.click();
    back.click();
    await settle();
    expect(cursor()).toBe(18);
  });

  it('steps a long brew by five seconds', async () => {
    create((h) => h.flow.set(flow(100, false)));
    await until(() => !!drawn());
    const back = element().querySelector<HTMLElement>('.slider ion-button');

    back.click();
    await settle();

    expect(cursor()).toBe(95);
    expect(nameOf(back)).toBe('GRAPH_CURSOR_BACK_OTHER');
    expect(texts('.time')).toEqual(['1:35']);
  });

  it('hides the values with the × of their bar and says so to its host', async () => {
    const setCursor = spyOn(
      UplotRenderer.prototype,
      'setCursor',
    ).and.callThrough();
    create();
    await until(() => !!drawn());

    element().querySelector<HTMLElement>('.values .hide').click();
    await settle();

    expect(host.values()).toBeFalse();
    expect(host.hidden).toBe(1);
    expect(element().querySelector('.values')).toBeNull();
    expect(setCursor.calls.mostRecent().args[0]).toBeNull();
  });

  it('names the lines at their ends while the values are hidden', async () => {
    create((h) => h.values.set(false));
    await until(() => texts('.names li').length > 0);

    expect(texts('.names li')).toEqual(['BREW_FLOW_WEIGHT', 'pH']);
    expect(element().querySelector('.names').getAttribute('aria-hidden')).toBe(
      'true',
    );
    const tops = [...element().querySelectorAll<HTMLElement>('.names li')].map(
      (each) => parseFloat(each.style.insetBlockStart),
    );
    // Weight ends high, pH low: the names follow.
    expect(tops[0]).toBeLessThan(tops[1]);

    view().toggleCurve('custom:ph');
    await settle();
    expect(texts('.names li')).toEqual(['BREW_FLOW_WEIGHT']);

    host.values.set(true);
    await settle();
    expect(element().querySelector('.names')).toBeNull();
  });

  it('sets the names below the plot in whole words with large text', async () => {
    document.documentElement.style.fontSize = '130%';
    refreshTextScale(document);
    try {
      create((h) => h.values.set(false));
      await until(() => texts('.legend li').length > 0);

      expect(texts('.legend li')).toEqual(['BREW_FLOW_WEIGHT', 'pH']);
      expect(element().querySelector('.names')).toBeNull();
      expect(
        element().querySelector('.legend').getAttribute('aria-hidden'),
      ).toBe('true');
      const plot = element().querySelector('.plot').getBoundingClientRect();
      const legend = element().querySelector('.legend').getBoundingClientRect();
      expect(legend.top).toBeGreaterThanOrEqual(plot.bottom);

      host.values.set(true);
      await settle();
      expect(element().querySelector('.legend')).toBeNull();
    } finally {
      document.documentElement.style.fontSize = '';
      // The text size is measured once for the app: other specs read it after.
      refreshTextScale(document);
    }
  });

  it('follows the theme with the graph and the curve colours', async () => {
    const setDark = spyOn(UplotRenderer.prototype, 'setDark').and.callThrough();
    create();
    await until(() => !!drawn());

    dark.set(true);
    await settle();

    expect(setDark).toHaveBeenCalledWith(true);
    expect(curves()[1].color).toBe('#abcdef');
  });

  it('follows the size of its box', async () => {
    const resize = spyOn(UplotRenderer.prototype, 'resize').and.callThrough();
    create();
    await until(() => !!drawn());

    (element().firstElementChild as HTMLElement).style.width = '280px';
    await until(() => resize.calls.mostRecent()?.args[0] === 280);

    expect(resize.calls.mostRecent().args[0]).toBe(280);
  });

  it('ends the values at a whole entry when the bar has no room for all', async () => {
    create((h) => h.reference.set(flow(30, false)));
    await until(() => !!drawn());
    const list = element().querySelector<HTMLElement>('.values .list');
    const box = element().firstElementChild as HTMLElement;

    box.style.height = '240px';
    await until(() => list.classList.contains('scrolls'));

    expect(list.classList).toContain('scrolls');
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    const bottom = list.getBoundingClientRect().bottom;
    const ends = [...list.children].map(
      (entry) => entry.getBoundingClientRect().bottom,
    );
    expect(ends.some((end) => Math.abs(end - bottom) <= 1)).toBeTrue();

    box.style.height = '900px';
    await until(() => !list.classList.contains('scrolls'));

    expect(list.style.maxBlockSize).toBe('');
    expect(list.scrollHeight).toBe(list.clientHeight);
  });

  it('shows a hint instead of a graph for a broken or missing profile', async () => {
    const mount = spyOn(UplotRenderer.prototype, 'mount').and.callThrough();
    create((h) => h.flow.set({ weight: 'nonsense' } as unknown as BrewFlow));
    await settle();

    expect(mount).not.toHaveBeenCalled();
    expect(chart().hidden).toBe(true);
    expect(element().querySelector('.hint').textContent.trim()).toBe(
      'GRAPH_CANNOT_BE_SHOWN',
    );
    expect(range()).toBeNull();

    host.flow.set(null);
    await settle();
    expect(element().querySelector('.hint')).not.toBeNull();
  });

  it('logs and stays empty when the chart library cannot load', async () => {
    spyOn(UplotRenderer.prototype, 'mount').and.rejectWith(
      new Error('chunk failed'),
    );
    create();
    await settle();

    expect(logError).toHaveBeenCalled();
    expect(drawn()).toBeNull();
  });

  it('releases the chart when it goes away', async () => {
    const destroy = spyOn(UplotRenderer.prototype, 'destroy').and.callThrough();
    const disconnect = spyOn(
      ResizeObserver.prototype,
      'disconnect',
    ).and.callThrough();
    create();
    await until(() => !!drawn());

    fixture.destroy();

    expect(destroy).toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalled();
  });

  it('shows the values and moves the slider in its steps when the graph is dragged', async () => {
    create((h) => h.values.set(false));
    await until(() => !!drawn());

    const over = chart().querySelector<HTMLElement>('.u-over');
    const rect = over.getBoundingClientRect();
    over.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: rect.left + rect.width * 0.333,
        clientY: rect.top + 10,
      }),
    );
    over.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
    await settle();

    expect(host.values()).toBeTrue();
    const value = cursor();
    expect(value).toBeGreaterThan(5);
    expect(value).toBeLessThan(8);
    expect(Math.round(value * 10)).toBe(value * 10);
  });

  it('leaves out names, values and cursor unless it is the large graph', async () => {
    create((h) => h.interactive.set(false));
    await until(() => !!drawn());

    expect(range()).toBeNull();
    expect(element().querySelector('.values')).toBeNull();
    expect(element().querySelector('.names')).toBeNull();
    expect(element().querySelector('table')).toBeNull();
    const over = chart().querySelector<HTMLElement>('.u-over');
    const rect = over.getBoundingClientRect();
    over.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + 10,
      }),
    );
    over.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
    await settle();
    expect(cursor()).toBe(20);
    expect(element().querySelector('.values')).toBeNull();
  });

  it('draws on the ground it sits on, like the live graph', async () => {
    create();
    await until(() => !!drawn());

    expect(getComputedStyle(chart()).backgroundColor).toBe('rgba(0, 0, 0, 0)');
  });

  it('exports the shown graph as a sharp picture in the theme of the app', async () => {
    const exportImage = spyOn(
      UplotRenderer.prototype,
      'exportImage',
    ).and.callThrough();
    dark.set(true);
    create();
    await until(() => !!drawn());
    const box = chart().getBoundingClientRect();

    const image = await view().exportImage();

    expect(image).toMatch(/^data:image\/png;base64,/);
    expect(exportImage).toHaveBeenCalledOnceWith({
      width: Math.floor(box.width),
      height: Math.floor(box.height),
      theme: 'dark',
      transparent: false,
      scale: 3,
    });
  });

  it('exports nothing while there is no graph drawn', async () => {
    create((h) => h.flow.set(null));
    await settle();

    await expectAsync(view().exportImage()).toBeRejectedWithError(
      'The graph is not drawn',
    );
  });
});
