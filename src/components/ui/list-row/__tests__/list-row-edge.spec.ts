import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import type { ValueFigure } from '../../../../interfaces/i18n/sentence';
import { ThumbComponent } from '../../thumb/thumb.component';
import { ListRowComponent, SublineGroup } from '../list-row.component';

@Component({
  imports: [ListRowComponent, ThumbComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<div [dir]="dir()" [style.width.px]="width()">
    <app-list-row
      leadFill
      title="Comandante C40"
      panelId="card"
      [subtitle]="subtitle()"
      [amount]="amount()"
      [objectCard]="dense()"
      [line]="!dense()"
      [expanded]="open()"
      [current]="current()"
    >
      <app-thumb bqLead size="edge" icon="beanconqueror-mill-hand" />
      @if (valued()) {
        <p bqValues style="height: 23px; margin: 0">5 brews</p>
      }
      <p bqExtra class="more" style="height: 50px; margin: 0">24 clicks</p>
    </app-list-row>
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal(390);
  public readonly open = signal(false);
  public readonly dense = signal(false);
  public readonly valued = signal(false);
  public readonly subtitle = signal<readonly (string | SublineGroup)[]>([
    'Hand grinder',
  ]);
  public readonly amount = signal<ValueFigure | undefined>(undefined);
  public readonly current = signal<boolean | undefined>(undefined);
}

describe('ListRowComponent with its picture at the edge', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const find = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const box = (selector: string) => find(selector).getBoundingClientRect();

  async function draw(): Promise<void> {
    refreshTextScale(document);
    await fixture.whenStable();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement as HTMLElement);
    await draw();
  });

  afterEach(() => {
    (fixture.nativeElement as HTMLElement).remove();
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  it('fills the card from its edge over its whole height, 84 wide, the words 10 off it', () => {
    const [card, picture] = [box('app-list-row'), box('app-thumb')];

    expect(card.height).toBe(72);
    expect([picture.left, picture.top, picture.width, picture.height]).toEqual([
      card.left,
      card.top,
      84,
      72,
    ]);
    expect(box('.title').left).toBe(card.left + 94);
  });

  it('is 60 wide beside the detail of a tablet', async () => {
    host.current.set(false);
    await draw();
    expect(box('app-thumb').width).toBe(60);
  });

  it('has an arrow towards the detail beside it, at the place of the one that opens', async () => {
    const opens = box('.chevron');
    const sign = () => find('.chevron') as HTMLIonIconElement;
    expect(sign().name).toBe('chevron-down-outline');

    host.current.set(false);
    await draw();
    expect(sign().name).toBe('chevron-forward-outline');
    expect(box('.chevron').right).toBe(opens.right);
    expect(box('.chevron').top).toBe(opens.top);

    host.dir.set('rtl');
    await draw();
    sign()
      .getAnimations()
      .forEach((turning) => turning.finish());
    // It turns its drawing itself there; turned once more it would point away again.
    expect(getComputedStyle(sign()).transform).toBe('none');
  });

  it('leaves the name the room up to the arrow, which stands 6 off the edge, in lines of 1.3', () => {
    const [card, name] = [box('app-list-row'), box('.text')];

    expect(box('.chevron').right).toBe(card.right - 6);
    expect(name.right).toBe(box('.chevron').left);
    expect(name.width).toBe(238);
    expect(getComputedStyle(find('.title')).lineHeight).toBe('20.8px');
  });

  it('sets an amount of 22 at the end of the line below the name, both on one line', async () => {
    host.subtitle.set(['92 brews', 'today']);
    host.amount.set({ number: '238', unit: 'g' });
    await draw();

    const [amount, line] = [box('.amount'), box('.sub')];
    expect(getComputedStyle(find('.amount')).fontSize).toBe('22px');
    expect(find('.amount').textContent).toBe('238\u00a0g');
    expect(find('.amount').getAttribute('aria-hidden')).toBe('true');
    // At the end of the head, below the arrow, which has 4 of room around its sign.
    expect(amount.right).toBe(box('.chevron').right - 4);
    expect(line.right).toBeLessThanOrEqual(amount.left);
    expect(amount.top).toBeLessThan(line.bottom);
    expect(amount.bottom).toBeGreaterThan(line.top);

    // Also without a line, and in large text below it.
    host.subtitle.set([]);
    await draw();
    expect(box('.amount').right).toBe(box('.chevron').right - 4);
    host.current.set(false);
    await draw();
    // Beside a detail an arrow towards it stands there.
    expect(box('.amount').right).toBe(box('.chevron').right - 4);
    host.current.set(undefined);
    host.subtitle.set(['92 brews', 'today']);
    document.documentElement.style.fontSize = '200%';
    await draw();
    expect(box('.amount').top).toBeGreaterThanOrEqual(box('.sub').bottom - 1);
  });

  it('sets values right below the words, without room for a line that is not there', async () => {
    host.valued.set(true);
    await draw();
    expect(box('.head').height).toBe(box('.text').height);
    const closed = box('app-thumb').height;

    host.open.set(true);
    await draw();
    expect(box('app-thumb').height).toBe(closed);
  });

  it('leads the state of a device with a dot, filled while it is on', async () => {
    const state = (lamp: boolean) => ({
      pieces: [lamp ? 'on' : 'standby'],
      unit: '',
      lamp,
    });
    host.subtitle.set(['Sanremo YOU', state(false)]);
    await draw();
    const ground = () => getComputedStyle(find('.lamp')).backgroundColor;
    expect([box('.lamp').width, box('.lamp').height]).toEqual([13, 13]);
    expect(getComputedStyle(find('.lamp')).borderTopWidth).toBe('2px');
    expect(ground()).toBe('rgba(0, 0, 0, 0)');

    host.subtitle.set(['Sanremo YOU', state(true)]);
    await draw();
    expect(ground()).toBe(getComputedStyle(find('.lit')).color);
    expect(getComputedStyle(find('.lit')).fontWeight).toBe('600');

    document.documentElement.style.fontSize = '200%';
    await draw();
    expect(box('.lamp').width).toBe(26);
  });

  it('sets what an open card adds apart by a line from edge to edge, right below the picture', async () => {
    expect(find('.rule')).toBeNull();

    host.open.set(true);
    await draw();
    const [card, line] = [box('app-list-row'), box('.rule')];

    expect([line.left, line.right, line.height]).toEqual([
      card.left,
      card.right,
      1,
    ]);
    expect(line.top).toBe(box('app-thumb').bottom);
  });

  it('is 60 wide on a phone of 320 and 56 in the compact view', async () => {
    host.width.set(320);
    await draw();
    expect(box('app-thumb').width).toBe(60);
    expect(box('.title').left).toBe(box('app-list-row').left + 70);

    host.width.set(390);
    host.dense.set(true);
    await draw();
    expect(box('app-thumb').width).toBe(56);
  });

  it('starts at the other edge from right to left', async () => {
    host.dir.set('rtl');
    await draw();

    expect(box('app-thumb').right).toBe(box('app-list-row').right);
  });

  it('keeps its height as the card opens, what it adds below over the whole width', async () => {
    host.open.set(true);
    await draw();

    expect(box('app-thumb').height).toBe(72);
    expect(box('.more').top).toBeGreaterThanOrEqual(box('app-thumb').bottom);
    expect(box('.more').left).toBe(box('app-list-row').left + 12);
  });

  it('leaves the whole card to the tap that opens it, and the picture out of what is read', () => {
    const picture = box('app-thumb');
    const hit = document.elementFromPoint(
      picture.left + picture.width / 2,
      picture.top + picture.height / 2,
    );

    expect(hit.closest('button')?.classList).toContain('head');
    expect(find('.edge').getAttribute('aria-hidden')).toBe('true');
  });

  it('goes at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    await draw();

    expect(find('app-thumb')).toBeNull();
    expect(box('.title').left).toBe(box('app-list-row').left + 12);

    // The name keeps its size, the line its way from edge to edge.
    host.open.set(true);
    await draw();
    const [card, line] = [box('app-list-row'), box('.rule')];
    expect(getComputedStyle(find('.title')).fontSize).toBe('32px');
    expect(getComputedStyle(find('.title')).lineHeight).toBe('41.6px');
    expect([line.left, line.right]).toEqual([card.left, card.right]);
  });
});
