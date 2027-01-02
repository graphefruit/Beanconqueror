import {
  Component,
  provideZonelessChangeDetection,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideIonicAngular } from '@ionic/angular';

import de from '../../../../assets/i18n/de.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { SwitchRowComponent } from '../switch-row.component';

/** Brings the tokens and blocks of the app. */
@Component({
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../../../../theme/bq-tokens.scss', '../../../../app/app.scss'],
  template: '',
})
class AppStylesComponent {}

describe('SwitchRowComponent', () => {
  let fixture: ComponentFixture<SwitchRowComponent>;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        // Draws the switch as in the app, also where no test before has started Ionic.
        provideIonicAngular({ mode: 'md' }),
      ],
    });
    fixture = TestBed.createComponent(SwitchRowComponent);
    fixture.componentRef.setInput('name', 'Start with the last values');
    fixture.componentRef.setInput('on', true);
    element = fixture.nativeElement as HTMLElement;
    element.style.width = '320px';
    document.body.append(element);
    await fixture.whenStable();
  });
  afterEach(() => element.remove());

  const set = async (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    await new Promise(requestAnimationFrame);
  };
  const toggle = () =>
    element.querySelector<HTMLIonToggleElement>('ion-toggle');
  const top = () =>
    toggle().getBoundingClientRect().top - element.getBoundingClientRect().top;

  it('names its switch by what is seen and tells of a tap', async () => {
    const switched: boolean[] = [];
    fixture.componentInstance.switched.subscribe((on) => switched.push(on));

    expect(toggle().textContent?.trim()).toBe('Start with the last values');
    expect(toggle().checked).toBeTrue();
    toggle().dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: false } }),
    );
    expect(switched).toEqual([false]);
  });

  it('switches once with each tap, on its name, its switch or the sentence below', async () => {
    const switched: boolean[] = [];
    fixture.componentInstance.switched.subscribe((on) => {
      switched.push(on);
      fixture.componentRef.setInput('on', on);
    });
    for (const inputs of [
      { hint: 'Applies to all.', hintOff: '' },
      { hint: 'Applies to all.', hintOff: 'Applies to none.' },
    ]) {
      await set(inputs);
      for (const [place, at] of [
        ['.hint', 0.1],
        ['.hint', 0.9],
        ['.name', 0.5],
        ['ion-toggle', 0.97],
      ] as const) {
        switched.length = 0;
        const was = toggle().checked;
        const { left, width, top, height } = element
          .querySelector(place)
          .getBoundingClientRect();
        const hit = document.elementFromPoint(
          left + width * at,
          top + height / 2,
        ) as HTMLElement;
        hit.click();
        await set({});
        expect(switched).withContext(`${place} at ${at}`).toEqual([!was]);
        expect(toggle().checked).toBe(!was);
      }
    }
  });

  it('says what it does now as the description of the switch, and only there', async () => {
    const said = () => toggle().getAttribute('aria-description');
    await set({ hint: 'Applies to all.', hintOff: 'Applies to none.' });
    expect(said()).toBe('Applies to all.');
    expect(element.querySelector('.hint').getAttribute('aria-hidden')).toBe(
      'true',
    );

    await set({ on: false });
    expect(said()).toBe('Applies to none.');

    await set({ hint: '', hintOff: '' });
    expect(said()).toBe('');
  });

  it('gives the switch its description once Ionic has loaded it, which would take it away before', async () => {
    const said = () => toggle().getAttribute('aria-description');
    const before = said();
    // As in the built app, where the row is drawn before the switch has loaded.
    toggle().classList.remove('hydrated');
    await set({ hint: 'Devices › Scale' });
    expect(said()).toBe(before);

    toggle().classList.add('hydrated');
    await new Promise(requestAnimationFrame);
    expect(said()).toBe('Devices › Scale');
  });

  it('has the longest name of a switch in one line on a phone of 390', async () => {
    TestBed.createComponent(AppStylesComponent);
    // That has taken the place of the row.
    document.body.append(element);
    // The card, between the gutters of the page and within its edge.
    element.style.width = '356px';
    element.style.fontFamily = 'Inter';
    await document.fonts.load('500 1rem Inter');
    await set({ name: de.FIELDS_REPEAT_SWITCH });

    const name = element.querySelector<HTMLElement>('.name');
    const lines = document.createRange();
    lines.selectNodeContents(name);
    expect(lines.getClientRects().length).toBe(1);
  });

  it('keeps the switch where it is when its hint comes or goes', async () => {
    const before = top();
    await set({
      hint: 'A hint that is long enough to need more than one line in this row',
    });

    expect(element.querySelector('.hint')).not.toBeNull();
    expect(top()).toBeCloseTo(before, 0);
  });

  it('gives its hint the whole row at large text, which needs the width', async () => {
    element.style.setProperty('--bq-toggle-width', '46px');
    element.style.setProperty('--bq-space-3', '12px');
    await set({ hint: 'A hint' });
    const end = () =>
      parseFloat(
        getComputedStyle(element.querySelector('.hint')).paddingInlineEnd,
      );
    expect(end()).toBeGreaterThan(0);

    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    await set({});
    const large = end();
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);

    expect(large).toBe(0);
  });

  it('keeps its height when one hint takes the place of another', async () => {
    await set({
      hint: 'On.',
      hintOff:
        'A hint that is long enough to need more than one line in this row',
    });
    const height = element.offsetHeight;
    const seen = () =>
      element.querySelector('.hint span:not(.unseen)')?.textContent;
    expect(seen()).toBe('On.');

    await set({ on: false });

    expect(seen()).toContain('A hint that is');
    expect(element.offsetHeight).toBe(height);
  });

  it('waits while a change is on its way, and goes back when it was not taken', async () => {
    await set({ busy: true });
    expect(toggle().disabled).toBeTrue();
    await set({ busy: false });
    toggle().checked = false;

    fixture.componentInstance.restore();
    expect(toggle().checked).toBeTrue();
  });
});
