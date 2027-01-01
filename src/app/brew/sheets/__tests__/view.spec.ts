import { TestBed } from '@angular/core/testing';

import { Capacitor } from '@capacitor/core';

import { FakeScale } from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { useScreen } from '../../../../test-utils/screen-size';
import { sourcesWith } from '../../../../test-utils/sources-with';
import type { LiveViewControls } from '../../brew-flow/live-view-sheet.component';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewFormActions } from '../../brew-form/brew-form-actions';
import { BrewFormLive } from '../../brew-form/brew-form-live';
import { BrewFormSheets } from '../../brew-form/brew-form-sheets';
import { BrewNewPage } from '../../brew-form/brew-new.page';
import { LiveLayer } from '../../brew-form/live-layer';

describe('the sheet "View" of a brew', () => {
  useScreen(390, 844);

  let form: OpenedForm<BrewNewPage>;

  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage, {});
    form.resize(390, 844);
    TestBed.inject(DeviceState).setScale(new FakeScale('mine'));
    form.session.sources.set(sourcesWith({ scale: true }));
    await form.filled();
    form.get(LiveLayer).open();
    await form.drawn();
  });

  afterEach(() => {
    TestBed.inject(DeviceState).setScale(null);
    form.close();
  });

  const run = (told: Parameters<BrewFormActions['run']>[0]) => {
    form.get(BrewFormActions).run(told);
    return form.drawn();
  };
  const open = async (): Promise<LiveViewControls> => {
    void form.get(BrewFormSheets).open('view');
    const { componentProps } = await form.questions.nextSheet();
    return (componentProps as { controls: LiveViewControls }).controls;
  };
  const chart = () => form.find('app-live-chart');
  const isLarge = () => form.all('.panel app-live-plate').length === 1;

  it('shows and hides a line of the live view, whose names keep their colours', async () => {
    const controls = await open();
    const visible = () =>
      controls
        .curves()
        .filter((curve) => curve.visible)
        .map(({ key }) => key);
    expect(visible()).toContain('weight');

    controls.toggleCurve('weight');
    await form.drawn();
    expect(visible()).not.toContain('weight');
    controls.toggleCurve('weight');
    await form.drawn();
    expect(visible()).toContain('weight');
  });

  it('has the values that the live view leaves out, once there are any', async () => {
    const { more } = await open();
    expect(more()).toEqual([]);

    form.session.start();
    form.session.clock.set({ seconds: 24, milliseconds: 0 });
    form.session.measured.set({ firstDrip: { seconds: 6, milliseconds: 0 } });
    form.session.send({ weight: 20, averageFlow: 1.3 });
    form.session.clock.set({ seconds: 25, milliseconds: 0 });
    expect(more().map(({ text }) => text)).toContain('1.30');
  });

  it('has them as they are now also before the brew, when no clock runs', async () => {
    const live = form.get(BrewFormLive);
    form.session.sources.set(sourcesWith({ scale: true, thermometer: true }));
    await form.drawn();
    const every = spyOn(window, 'setInterval').and.callThrough();
    const ends = spyOn(window, 'clearInterval').and.callThrough();
    const { more } = await open();
    const [looksAgain, pause] = every.calls.mostRecent().args as [
      () => void,
      number,
    ];
    expect(pause).toBe(1000);
    // It is closed at once here, where nobody asks anything.
    expect(ends).toHaveBeenCalledWith(every.calls.mostRecent().returnValue);

    live.room.set(0);
    const texts = () => more().map(({ text }) => text);
    form.session.send({ weight: 0, temperature: 80 });
    expect(texts()).toContain('80.0');
    form.session.send({ temperature: 93 });
    expect(texts()).toContain('80.0');
    looksAgain();
    expect(texts()).toContain('93.0');
  });

  it('puts the numbers away, for the brews to come as well', async () => {
    const controls = await open();
    expect(controls.graphOnly()).toBeFalse();
    expect(isLarge()).toBeTrue();

    controls.setGraphOnly(true);
    await form.drawn();
    expect(isLarge()).toBeFalse();
    expect(form.find('app-header app-live-plate').textContent).toContain(
      '0:00',
    );
    expect(form.changes).toEqual([
      {
        live_view_parts: 'graph',
        maximize_hide_value_cards_on_maximize_screen: true,
      },
    ]);
  });

  it('is not needed for that: a tap on the chart does the same, and back', async () => {
    chart().click();
    await form.drawn();
    expect(isLarge()).toBeFalse();

    chart().click();
    await form.drawn();
    expect(isLarge()).toBeTrue();
  });

  it('leads to the reference curve', async () => {
    const controls = await open();
    const sheets = form.get(BrewFormSheets);
    const opened = spyOn(sheets, 'open').and.resolveTo();
    controls.chooseReference();
    expect(opened).toHaveBeenCalledOnceWith('reference');
  });

  it('offers a camera on an iPhone alone, which stops as the live view closes', async () => {
    expect((await open()).camera).toBeUndefined();

    spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
    const { camera } = await open();
    expect(camera()).toBeFalse();
    const live = form.get(BrewFormLive).camera();
    const stop = spyOn(live, 'stop').and.resolveTo();
    live.isOn.set(true);
    await form.drawn();
    expect(form.all('.camera').length).toBe(1);
    expect(stop).not.toHaveBeenCalled();

    // The clock alone has no place for it, and nothing that switches it off.
    form.session.sources.set(sourcesWith({}));
    await form.drawn();
    expect(stop).toHaveBeenCalled();
    stop.calls.reset();

    await run({ do: 'press', action: 'start' });
    form.get(LiveLayer).close();
    await form.drawn();
    expect(stop).toHaveBeenCalled();
  });
});
