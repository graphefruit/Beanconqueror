import { Component, signal, ViewEncapsulation } from '@angular/core';

import { Announcer } from '../../../../../services/a11y/announcer.service';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { runFramesAtOnce } from '../../../../../test-utils/frames-at-once';
import { StopAtWeightComponent } from '../stop-at-weight.component';

@Component({
  imports: [StopAtWeightComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-stop-at-weight
      [grams]="grams()"
      [source]="source()"
      [off]="off()"
      [isWeighed]="isWeighed()"
      (changed)="changes.push($event)"
      (switchedOn)="on = on + 1"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly grams = signal(36);
  public readonly source = signal('Je Bohne · P1');
  public readonly off = signal('Aus: P1 läuft vollständig durch.');
  public readonly isWeighed = signal(true);
  public readonly changes: number[] = [];
  public on = 0;
}

describe('StopAtWeightComponent', () => {
  let page: DrawnPart<HostComponent>;
  let said: string[];

  beforeEach(async () => {
    runFramesAtOnce();
    said = [];
    page = new DrawnPart<HostComponent>();
    await page.open(HostComponent, [
      {
        provide: Announcer,
        useValue: { announce: (text: string) => said.push(text) },
      },
    ]);
  });
  afterEach(() => page.close());

  const toggle = () => page.find<HTMLIonToggleElement>('ion-toggle');
  const turn = (checked: boolean) =>
    toggle().dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked } }),
    );
  const words = (selector: string) =>
    page.find(selector).textContent?.replace(/\s+/g, ' ').trim();

  it('is a switch, and below it the weight with where it comes from', () => {
    expect(toggle().textContent?.trim()).toBe('Stopp bei Gewicht');
    expect(toggle().checked).toBeTrue();
    expect(page.find<HTMLInputElement>('app-stepper input').value).toBe('36,0');
    expect(words('app-stepper .name')).toBe('Gewicht');
    expect(words('app-stepper .source')).toBe('Je Bohne, P1');
    expect(page.all('.off')).toEqual([]);
  });

  it('tells a weight that somebody has set, in half grams', () => {
    page.find('app-stepper button:last-of-type').click();

    expect(page.host.changes).toEqual([36.5]);
    expect(page.host.on).toBe(0);
  });

  it('tells that it was switched off, and says then what the shot does', async () => {
    turn(false);
    expect(page.host.changes).toEqual([0]);

    page.host.grams.set(0);
    await page.drawn();
    expect(toggle().checked).toBeFalse();
    expect(words('.off')).toBe('Aus: P1 läuft vollständig durch.');
    expect(page.all('app-stepper')).toEqual([]);
    expect(said).toEqual(['Aus: P1 läuft vollständig durch.']);
  });

  it('asks for a weight once it is switched on, as it knows none itself', async () => {
    page.host.grams.set(0);
    await page.drawn();
    turn(true);

    expect(page.host.on).toBe(1);
    expect(page.host.changes).toEqual([]);
  });

  it('says the weight that has come with another program, but not one of its own twice', async () => {
    page.find('app-stepper button:last-of-type').click();
    page.host.grams.set(36.5);
    page.host.source.set('von dir · P1');
    await page.drawn();
    // The stepper itself.
    expect(said.length).toBe(1);

    page.host.grams.set(40);
    page.host.source.set('Je Bohne · P2');
    await page.drawn();
    expect(said.slice(1)).toEqual(['Gewicht 40 Gramm, Je Bohne, P2']);
  });

  it('says that nothing stops the shot without a scale, in its place', async () => {
    page.host.isWeighed.set(false);
    await page.drawn();

    expect(words('.note')).toBe(
      'Stopp bei Gewicht geht nur mit Waage. Ohne Waage stoppt die App nicht.',
    );
    expect(page.all('ion-toggle, app-stepper')).toEqual([]);
  });

  it('has its words at the edge of the sheet, and its switch at the other', async () => {
    for (const [width, text] of [
      [390, 100],
      [320, 100],
      [320, 200],
    ]) {
      await page.resize(width, text);
      const { from, to } = page.place('app-stepper');
      expect([from, to]).toEqual([16, width - 16]);
    }
  });
});
