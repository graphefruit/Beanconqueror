import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { VALUE_PICKER_PORT } from '../../services/ports/value-picker-port';
import { FakeValuePickerPort } from '../../test-utils/fake-value-picker-port';
import { ChooseDateOverlayDirective } from '../choose-date.directive';
import { TransformDateDirective } from '../transform-date';

@Component({
  imports: [ChooseDateOverlayDirective],
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- the hosts of the directive are Eager
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<button choose-date-overlay [(data)]="date">Pick</button>
    <span>{{ date }}</span>`,
})
class EagerHostComponent {
  public date = '';
}

@Component({
  imports: [ChooseDateOverlayDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button choose-date-overlay [(data)]="date">Pick</button>
    <span>{{ date }}</span>`,
})
class OnPushHostComponent {
  public date = '';
}

/** As bean-filter uses it: the field shows the date through transform-date. */
@Component({
  imports: [ChooseDateOverlayDirective, TransformDateDirective],
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- the hosts of the directive are Eager
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<div
    choose-date-overlay
    [(data)]="date"
    [transform-date]
    displayFormat="DD.MM.YYYY"
  >
    <input readonly aria-label="Roast date from" />
  </div>`,
})
class FieldHostComponent {
  public date = '';
}

describe('ChooseDateOverlayDirective without a zone', () => {
  let picker: FakeValuePickerPort;
  let capacitor: boolean;

  beforeEach(() => {
    picker = new FakeValuePickerPort();
    capacitor = true;
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: VALUE_PICKER_PORT, useValue: picker },
        { provide: Platform, useValue: { is: () => capacitor } },
      ],
    });
  });

  async function render<T>(_host: new () => T): Promise<ComponentFixture<T>> {
    const fixture = TestBed.createComponent(_host);
    await fixture.whenStable();
    return fixture;
  }

  function shownText(_fixture: ComponentFixture<unknown>): string {
    return (_fixture.nativeElement as HTMLElement).querySelector('span')
      .textContent;
  }

  function pick(_fixture: ComponentFixture<unknown>): void {
    (_fixture.nativeElement as HTMLElement).querySelector('button').click();
  }

  for (const host of [EagerHostComponent, OnPushHostComponent]) {
    describe(`in a ${host.name}`, () => {
      it('shows the date the native picker chose', async () => {
        const chosen = new Date('2026-03-04T10:00:00.000Z');
        picker.answer = { ok: true, value: { kind: 'chosen', date: chosen } };
        const fixture = await render(host);
        pick(fixture);
        await fixture.whenStable();
        await fixture.whenStable();

        expect(shownText(fixture)).toBe(chosen.toISOString());
      });

      it('opens on the stored date and keeps it when closed', async () => {
        const stored = '2026-03-04T10:00:00.000Z';
        const fixture = TestBed.createComponent<EagerHostComponent>(host);
        fixture.componentInstance.date = stored;
        await fixture.whenStable();

        pick(fixture);
        await fixture.whenStable();

        expect(picker.starts).toEqual([new Date(stored)]);
        expect(shownText(fixture)).toBe(stored);
      });
    });
  }

  it('shows the chosen date in the field, without passing the click on', async () => {
    picker.answer = {
      ok: true,
      value: { kind: 'chosen', date: new Date(2026, 2, 4, 12) },
    };
    const fixture = await render(FieldHostComponent);
    const host = fixture.nativeElement as HTMLElement;
    const parentClick = jasmine.createSpy('parentClick');
    host.addEventListener('click', parentClick);
    const field = host.querySelector('input');
    field.focus();
    field.click();

    expect(parentClick).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(field);

    await fixture.whenStable();

    expect(field.value).toBe('04.03.2026');
  });

  it('picks yesterday in the browser, where there is no native picker', async () => {
    capacitor = false;
    const fixture = await render(EagerHostComponent);
    pick(fixture);
    await fixture.whenStable();

    expect(picker.starts).toEqual([]);
    const picked = new Date(shownText(fixture)).getTime();
    expect(Date.now() - picked).toBeGreaterThan(23 * 3600 * 1000);
    expect(Date.now() - picked).toBeLessThan(25 * 3600 * 1000);
  });
});
