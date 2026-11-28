import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { ChooseDateOverlayDirective } from '../choose-date.directive';
import { TransformDateDirective } from '../transform-date';

interface PickerOptions {
  mode: string;
  date: Date;
  okText: string;
  success: (_date: Date | undefined) => void;
  error: () => void;
}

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
  let shown: PickerOptions[];
  let capacitor: boolean;
  const global = window as unknown as { cordova?: unknown };
  const originalCordova = global.cordova;

  beforeEach(() => {
    shown = [];
    capacitor = true;
    global.cordova = {
      plugins: {
        DateTimePicker: {
          show: (_options: PickerOptions) => shown.push(_options),
        },
      },
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: Platform, useValue: { is: () => capacitor } },
      ],
    });
  });

  afterEach(() => {
    global.cordova = originalCordova;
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

  /** The native picker answers outside the Angular zone. */
  function answerOutsideTheZone(_date: Date | undefined): void {
    Zone.root.run(() => shown[0].success(_date));
  }

  for (const host of [EagerHostComponent, OnPushHostComponent]) {
    describe(`in a ${host.name}`, () => {
      it('shows the date the native picker chose', async () => {
        const fixture = await render(host);
        pick(fixture);
        expect(shown.length).toBe(1);
        expect(shown[0].mode).toBe('date');

        const chosen = new Date('2026-03-04T10:00:00.000Z');
        answerOutsideTheZone(chosen);
        await fixture.whenStable();

        expect(shownText(fixture)).toBe(chosen.toISOString());
      });

      it('clears the date when the picker deletes it', async () => {
        const fixture = await render(host);
        pick(fixture);
        answerOutsideTheZone(new Date('2026-03-04T10:00:00.000Z'));
        await fixture.whenStable();

        pick(fixture);
        Zone.root.run(() => shown[1].success(undefined));
        await fixture.whenStable();

        expect(shownText(fixture)).toBe('');
      });
    });
  }

  it('shows the chosen date in the field, without passing the click on', async () => {
    const fixture = await render(FieldHostComponent);
    const host = fixture.nativeElement as HTMLElement;
    const parentClick = jasmine.createSpy('parentClick');
    host.addEventListener('click', parentClick);
    const field = host.querySelector('input');
    field.focus();
    field.click();

    expect(parentClick).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(field);
    expect(shown[0].okText).toBe('CHOOSE');

    answerOutsideTheZone(new Date(2026, 2, 4, 12));
    await fixture.whenStable();

    expect(field.value).toBe('04.03.2026');
  });

  it('picks yesterday in the browser, where there is no native picker', async () => {
    capacitor = false;
    const fixture = await render(EagerHostComponent);
    pick(fixture);
    await fixture.whenStable();

    expect(shown.length).toBe(0);
    const picked = new Date(shownText(fixture)).getTime();
    expect(Date.now() - picked).toBeGreaterThan(23 * 3600 * 1000);
    expect(Date.now() - picked).toBeLessThan(25 * 3600 * 1000);
  });
});
