import {
  Component,
  provideZonelessChangeDetection,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Sentence } from '../../../../interfaces/i18n/sentence';
import { OpenRowComponent } from '../open-row.component';

@Component({
  imports: [OpenRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div [style.width.px]="width()">
    <app-open-row name="First" />
    <app-open-row
      controlId="row"
      [name]="name()"
      [value]="value()"
      [hint]="hint()"
      [warning]="warning()"
      [warningRoom]="warningRoom()"
      [strong]="strong()"
      [adds]="adds()"
      [still]="still()"
      [locked]="locked()"
      [said]="said()"
      (opened)="opened = opened + 1"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(358);
  public readonly name = signal('P1');
  public readonly value = signal<Sentence>('');
  public readonly hint = signal<string | string[]>('');
  public readonly warning = signal('');
  public readonly warningRoom = signal(false);
  public readonly strong = signal(false);
  public readonly adds = signal(false);
  public readonly still = signal(false);
  public readonly locked = signal(false);
  public readonly said = signal('');
  public opened = 0;
}

describe('OpenRowComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let row: HTMLElement;

  const create = () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    row = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      'app-open-row',
    )[1];
  };
  afterEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  const key = () => row.querySelector<HTMLButtonElement>('button');
  const words = (part: Element | null) =>
    part?.textContent?.trim().replace(/\s+/g, ' ');
  const box = (part: string) => row.querySelector(part).getBoundingClientRect();

  it('is a button named by all it shows, and opens a dialog', async () => {
    create();
    host.value.set([
      { number: '36', unit: 'g' },
      ' · ',
      { number: '0.90', unit: 's' },
    ]);
    host.hint.set(['learned from 14 shots', 'on and in the Wi-Fi?']);
    await fixture.whenStable();

    expect(words(key())).toBe(
      'P1 36 g, 0.90 s learned from 14 shots on and in the Wi-Fi?',
    );
    expect(key().getAttribute('aria-haspopup')).toBe('dialog');
    key().click();
    expect(host.opened).toBe(1);
  });

  it('has the value at the end of the line of its name, and its line below both', async () => {
    create();
    host.value.set('off');
    host.hint.set('runs until you stop it');
    await fixture.whenStable();

    expect(box('.value').left).toBeGreaterThan(box('.name').left);
    expect(box('.value').top).toBeLessThan(box('.name').bottom);
    expect(box('.lines').top).toBeGreaterThanOrEqual(box('.name').bottom);
    expect(box('.row').height).toBeGreaterThanOrEqual(52);
    expect(getComputedStyle(row).borderBlockStartWidth).toBe('1px');
    const first = row.previousElementSibling;
    expect(getComputedStyle(first).borderBlockStartWidth).toBe('0px');
  });

  it('keeps the row in its width with a long name and a long value', async () => {
    create();
    host.width.set(288);
    host.name.set('Donaudampfschifffahrtsgesellschaft');
    host.value.set('Sanfter Einstieg mit langem Namen');
    await fixture.whenStable();

    expect(row.scrollWidth).toBeLessThanOrEqual(288);
    expect(box('.arrow').right).toBeLessThanOrEqual(box('.row').right);
    expect(box('.name').right).toBeLessThanOrEqual(box('.value').left);
  });

  it('puts the value below the name at large text', async () => {
    document.documentElement.style.fontSize = '32px';
    refreshTextScale(document);
    create();
    host.width.set(288);
    host.value.set('off');
    host.hint.set('runs until you stop it');
    await fixture.whenStable();

    expect(box('.value').top).toBeGreaterThanOrEqual(box('.name').bottom);
    expect(box('.lines').top).toBeGreaterThanOrEqual(box('.value').bottom);
  });

  it('stays in reach while it is locked, and tells of a tap so its reason can be said', async () => {
    create();
    host.hint.set('machine not reachable');
    host.locked.set(true);
    await fixture.whenStable();

    expect(key().disabled).toBeFalse();
    expect(key().getAttribute('aria-disabled')).toBe('true');
    expect(key().getAttribute('aria-haspopup')).toBeNull();
    key().click();
    expect(host.opened).toBe(1);
  });

  it('is heard in one sentence of its own where what it shows reads badly', async () => {
    create();
    host.said.set('P1 of the brew, stops at 36 grams, volume too small');
    host.warning.set('Volume too small');
    await fixture.whenStable();

    expect(words(key().querySelector('.visually-hidden'))).toBe(
      'P1 of the brew, stops at 36 grams, volume too small',
    );
    expect(key().querySelector('.shown').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(key().hasAttribute('aria-label')).toBeFalse();
  });

  it('can keep the place of a warning that may come later', async () => {
    create();
    host.hint.set('learned from 14 shots');
    host.warningRoom.set(true);
    await fixture.whenStable();
    const height = box('.row').height;
    expect(words(key())).toBe('P1 learned from 14 shots');

    host.warning.set('Volume too small');
    await fixture.whenStable();
    expect(row.querySelector('.room')).toBeNull();
    expect(Math.abs(box('.row').height - height)).toBeLessThan(0.5);
  });

  for (const textSize of ['', '32px']) {
    it(`shows no empty line where the warning may come${textSize ? ', at 200 %' : ''}`, async () => {
      document.documentElement.style.fontSize = textSize;
      refreshTextScale(document);
      create();
      host.hint.set('learned from 14 shots');
      host.warningRoom.set(true);
      await fixture.whenStable();
      const [name, hint] = [box('.name'), box('.line')];
      const { top, bottom } = box('.row');

      // As far from the upper edge as from the lower one, with the arrow beside the name.
      expect(
        Math.abs(name.top - top - (bottom - hint.bottom)),
      ).toBeLessThanOrEqual(1);
      expect(hint.top - name.bottom).toBeLessThanOrEqual(5);
    });
  }

  it('has a plus and no arrow where it adds something', async () => {
    create();
    host.adds.set(true);
    await fixture.whenStable();
    expect(row.querySelector('.plus')).not.toBeNull();
    expect(row.querySelector('.arrow')).toBeNull();
  });

  it('is no button where it only shows, and is read in its own words', async () => {
    create();
    host.still.set(true);
    host.value.set('off');
    host.said.set('P1, off');
    await fixture.whenStable();

    expect(key()).toBeNull();
    expect(row.querySelector('.arrow')).toBeNull();
    expect(words(row.querySelector('.visually-hidden'))).toBe('P1, off');
    expect(row.querySelector('.shown').getAttribute('aria-hidden')).toBe(
      'true',
    );
  });
});
