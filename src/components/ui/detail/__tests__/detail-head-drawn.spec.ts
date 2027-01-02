import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { DetailHeadComponent } from '../detail-head.component';

@Component({
  imports: [DetailHeadComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
  ],
  template: `<div
    class="page"
    lang="de"
    [dir]="dir()"
    [style.width.px]="width()"
  >
    <app-detail-head [name]="name()" [keepsLead]="keepsLead()">
      <span bqLead style="display: block; width: 76px; height: 76px"></span>
    </app-detail-head>
  </div>`,
})
class HostComponent {
  public readonly width = signal(320);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly name = signal('Collection Sweet Daterra');
  public readonly keepsLead = signal(false);
}

describe('the head of a detail as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(() => part.open(HostComponent));
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  async function draw(width: number, textSize = 100): Promise<void> {
    await part.resize(width, textSize);
    refreshTextScale(document);
    await part.drawn();
    await part.drawn();
  }

  /** The words in the order they are read from the left, line after line. */
  const words = () =>
    part
      .all('.word')
      .map((word) => ({
        text: word.textContent,
        box: word.getBoundingClientRect(),
      }))
      .sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
      .map(({ text }) => text)
      .join(' ');

  it('keeps the words of a Latin name in their order from right to left, at its end of the line', async () => {
    part.host.dir.set('rtl');
    for (const textSize of [100, 200]) {
      await draw(360, textSize);
      expect(words())
        .withContext(`${textSize} %`)
        .toBe('Collection Sweet Daterra');
    }
    const name = part.find('.name').getBoundingClientRect();
    const last = part.all('.word').at(-1).getBoundingClientRect();
    expect(last.right).toBeCloseTo(name.right, 0);
  });

  it('sets a word smaller that breaks beside a picture which stays, so it takes no line more', async () => {
    part.host.keepsLead.set(true);
    part.host.name.set('Siebträgermaschinenwaagenunterstellplattform');
    for (const width of [390, 430]) {
      await draw(width);
      const { height } = part.find('.name').getBoundingClientRect();
      // Two lines of 18.
      expect(height).withContext(`${width}`).toBeCloseTo(43.2, 0);
    }
    part.host.name.set('Waage in der Büroküche');
    await draw(390);
    expect(getComputedStyle(part.find('.name')).fontSize).toBe('22px');
  });
});
