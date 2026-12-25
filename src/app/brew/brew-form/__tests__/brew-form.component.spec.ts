import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { BrewReading } from '../../../../brew-session/brew-session';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { tap } from '../../../../test-utils/tap';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewFormActions } from '../brew-form-actions';
import { BrewFormSave } from '../brew-form-save';
import { BrewNewPage } from '../brew-new.page';
import { OpenedForm } from './opened-form';

describe('the form of a brew that is being saved', () => {
  it('cannot be used until that has failed', async () => {
    runFramesAtOnce();
    const isSaving = signal(false);
    TestBed.overrideProvider(BrewFormSave, { useValue: { isSaving } });
    const form = new OpenedForm(BrewNewPage, {});
    await form.filled();
    const { inert: before } = form.find('app-brew-form');

    isSaving.set(true);
    await form.drawn();
    const { inert: meanwhile } = form.find('app-brew-form');
    form.close();

    expect([before, meanwhile]).toEqual([false, true]);
  });
});

describe('the form of a brew', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(() => {
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage, {});
  });

  afterEach(() => form.close());

  const cards = () =>
    [...form.find('.cards').children].map(({ tagName }) =>
      tagName.toLowerCase().replace('app-', ''),
    );
  const bar = () => form.find('app-brew-bar');

  it('has head, plate and bar at once, and says that it is busy until its cards stand', async () => {
    await form.drawn();
    expect(form.all('app-form-head, app-brew-plate, app-brew-bar').length).toBe(
      3,
    );

    await form.filled();
    expect(form.isBusy()).toBeFalse();
    expect(cards().length).toBeGreaterThan(3);
  });

  it('has a card for the beans of a blend and one for what the devices send', async () => {
    await form.filled();
    form.get(BrewEntryEditor).addBean('brazil');
    form.session.sources.set(
      sourcesWith({ scale: true, pressureSensor: true }),
    );
    await form.drawn();

    expect(cards()).toEqual(
      jasmine.arrayContaining(['beans-card', 'measuring-card']),
    );
    expect(form.find('app-beans-card').textContent).toContain('brazil');
    expect(form.find('app-readings').textContent).toContain('Scale');

    tap(form.find('app-measuring-card'), 'Live');
    await form.drawn();
    expect(form.find('app-live-view').hidden).toBeFalse();
  });

  it('plays a shot with its bar: what stands above changes with it', async () => {
    await form.filled();
    const before = cards();
    expect(form.all('app-form-head .head-save').length).toBe(1);

    tap(bar(), 'Start timer');
    expect(form.session.pressed).toEqual(['start']);
    form.session.start();
    await form.drawn();

    // It cannot be saved while it runs, neither above nor below.
    expect(form.all('app-form-head .head-save').length).toBe(0);
    tap(bar(), 'Done');
    form.session.stop();
    await form.drawn();

    expect(form.session.pressed).toEqual(['start', 'finish']);
    expect(form.all('app-result-plate').length).toBe(1);
    expect(form.all('app-brew-plate').length).toBe(0);
    expect(cards()).not.toEqual(before);
    expect(cards()[0]).toBe('rating-card');
  });

  it('counts a number that is still being typed before any key', async () => {
    await form.filled();
    const field = document.createElement('input');
    field.addEventListener('blur', () =>
      form
        .get(BrewFormActions)
        .run({ do: 'enter', field: 'grind_weight', text: field.value }),
    );
    form.find('app-brew-plate').append(field);
    field.value = '18,5';
    field.focus();

    tap(form.find('app-form-head'), 'Brew options');

    expect(form.brew.entry().draft.values.grind_weight).toBe(18.5);
  });

  it('counts it also for a brew that a device begins', async () => {
    await form.filled();
    const field = document.createElement('input');
    field.addEventListener('blur', () =>
      form
        .get(BrewFormActions)
        .run({ do: 'enter', field: 'coffee_blooming_time', text: '5' }),
    );
    form.find('app-brew-plate').append(field);
    field.focus();

    form.session.start('scaleWeight');

    // It was meant for the brew that begins, so nobody is asked for it any more.
    expect(form.brew.plan().wants.bloom).toBeFalse();
    expect(form.brew.entry().corrected).toEqual({});
  });

  it('opens the live view over itself and leads back', async () => {
    await form.filled();

    form.get(BrewFormActions).run({ do: 'live' });
    await form.drawn();
    expect(form.find('app-live-view').hidden).toBeFalse();
    expect(form.find('ion-content').inert).toBeTrue();
    expect(form.find('ion-header').inert).toBeTrue();
    expect(form.find('app-form-foot').closest('[inert]')).toBeNull();

    tap(form.find('app-live-view'), '‹');
    await form.drawn();
    expect(form.find('app-live-view').hidden).toBeTrue();
    expect(form.find('ion-content').inert).toBeFalse();
  });

  it('gives a part below the live view nothing new until that closes', async () => {
    await form.filled();
    form.session.start();
    form.get(BrewFormActions).run({ do: 'live' });
    await form.drawn();
    const before = form.find('ion-content').textContent;

    form.session.clock.set({ seconds: 12, milliseconds: 0 });
    form.session.measured.set({ beverage: 20 });
    form.session.send({ weight: 20 } satisfies Partial<BrewReading>);
    await form.drawn();
    expect(form.find('ion-content').textContent).toBe(before);

    form.session.stop();
    await form.drawn();
    expect(form.find('ion-content').textContent).toContain('20');
  });
});
