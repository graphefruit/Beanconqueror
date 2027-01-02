import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { UIFileHelper } from '../../../../services/uiFileHelper';
import { ThumbComponent } from '../thumb.component';

/** Beside each other in a strip of 200 by 80, with the tokens of the app. */
@Component({
  imports: [ThumbComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  // As app.scss colours every icon.
  styles: 'ion-icon { color: var(--beanconqueror-icon-color); }',
  template: `<div
    style="display: grid; grid-template: 80px / 44px 156px"
    [dir]="dir()"
  >
    <app-thumb
      [icon]="icon()"
      [image]="image()"
      [size]="size()"
      [fill]="fill()"
      [roast]="roast()"
    />
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly icon = signal('beanconqueror-preparation-v60');
  public readonly image = signal<string | undefined>(undefined);
  public readonly size = signal<'small' | 'row' | 'head' | 'edge'>('row');
  public readonly fill = signal(false);
  public readonly roast = signal(0);
}

describe('ThumbComponent in a size of its own', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function find(selector: string): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector(selector);
  }

  function box(selector: string): DOMRect {
    return find(selector).getBoundingClientRect();
  }

  function side(selector = 'app-thumb'): number[] {
    const { width, height } = box(selector);
    return [width, height];
  }

  /** The drawn part of a V60 on the tile: how wide, and how far its middle is off. */
  function drawnV60(): { wide: number; aside: number; down: number } {
    const [drawing, tile] = [box('.drawing'), box('app-thumb')];
    const at = (from: number, share: number) => from + share * drawing.width;
    return {
      wide: (0.85 - 0.153) * drawing.width,
      aside:
        at(drawing.left, (0.153 + 0.85) / 2) - (tile.left + tile.right) / 2,
      down: at(drawing.top, (0.287 + 0.722) / 2) - (tile.top + tile.bottom) / 2,
    };
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve(undefined) },
        },
      ],
    });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement as HTMLElement);
    await render();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('is 40, 48, 96 for a drawing in the head of a page, or 84, on the ground and with the corners of all tiles', async () => {
    const sides: number[][] = [];
    for (const size of ['small', 'row', 'head', 'edge'] as const) {
      host.size.set(size);
      await render();
      sides.push(side());
    }

    expect(sides).toEqual([
      [40, 40],
      [48, 48],
      [96, 96],
      [84, 84],
    ]);
    const { borderRadius, backgroundColor } = getComputedStyle(
      find('app-thumb'),
    );
    expect(borderRadius).toBe('12px');
    expect(backgroundColor).toBe('rgb(243, 233, 220)');
  });

  it('draws the drawings of a list alike, however high their cards are', async () => {
    host.size.set('edge');
    host.icon.set('beanconqueror-mill-electric');
    const drawn: number[] = [];
    for (const height of ['80px', '97px', '120px']) {
      find('app-thumb').style.setProperty('--bq-lead-height', height);
      await render();
      // The drawn part is 0.81 of the height of its square.
      drawn.push(Math.round(0.81 * box('.drawing').height));
    }
    expect(drawn).toEqual([69, 69, 69]);
  });

  it('gives glass two fine shadows for an edge, which its place may take away', async () => {
    const shadows = () =>
      getComputedStyle(find('.drawing')).filter.match(/drop-shadow/g)?.length ??
      0;
    expect(shadows()).toBe(4);

    host.icon.set('beanconqueror-preparation-tricolate');
    await render();
    expect(shadows()).toBe(2);

    find('app-thumb').style.setProperty('--bq-thumb-glass-edge', 'none');
    expect(shadows()).toBe(0);
  });

  it('is 76 in the head of a page with a sign or a picture of a pack', async () => {
    host.size.set('head');
    host.image.set('/assets/img/water-presets/empirical-water-spring.png');
    await render();
    expect(side()).toEqual([76, 76]);

    host.image.set(undefined);
    host.icon.set('beanconqueror-nodo-coffee-bean');
    await render();
    expect(side()).toEqual([76, 76]);
  });

  it('fills its place, which rounds its corners', async () => {
    host.fill.set(true);
    await render();

    expect(side()).toEqual([44, 80]);
    expect(getComputedStyle(find('app-thumb')).borderRadius).toBe('0px');
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`draws the drawn part, not its square, on most of the tile and in its middle, ${dir}`, async () => {
      host.dir.set(dir);
      await render();
      expect(drawnV60().wide).toBeCloseTo(0.92 * 48, 0);
      expect(drawnV60().aside).toBeCloseTo(0, 0);
      expect(drawnV60().down).toBeCloseTo(0, 0);

      host.fill.set(true);
      await render();
      expect(drawnV60().wide).toBeCloseTo(0.92 * 44, 0);
      expect(drawnV60().aside).toBeCloseTo(0, 0);
      expect(drawnV60().down).toBeCloseTo(0, 0);
    });
  }

  it('draws a picture of the app the same way', async () => {
    host.icon.set('beanconqueror-nodo-coffee-maker');
    host.image.set(
      '/assets/custom-ion-icons/beanconqueror-preparation-v60.svg',
    );
    await render();

    expect(find('.drawing').tagName).toBe('IMG');
    expect(drawnV60().wide).toBeCloseTo(0.92 * 48, 0);
    expect(drawnV60().aside).toBeCloseTo(0, 0);
  });

  it('leaves the drawings the colours they were painted in, in either mode', () => {
    const { style } = document.documentElement;
    const roles = [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .flatMap((rule) => [...((rule as CSSStyleRule).style ?? [])])
      .filter((name) => name.startsWith('--il-') && name !== '--il-kachel');
    expect(new Set(roles).size).toBeGreaterThan(10);

    for (const role of roles) {
      style.setProperty(role, '#123456');
      expect(getComputedStyle(find('ion-icon')).getPropertyValue(role))
        .withContext(role)
        .toBe('');
      style.removeProperty(role);
    }
  });

  it('has a quiet edge around a pale drawing, and none around a dark one or a sign', async () => {
    const edge = (selector = 'ion-icon') =>
      getComputedStyle(find(selector)).filter;
    expect(edge()).toContain('drop-shadow(rgba(122, 95, 74, 0.5) 1px 0px 0px)');

    for (const other of ['mill-hand', 'nodo-coffee-bean']) {
      host.icon.set(`beanconqueror-${other}`);
      await render();
      expect(edge()).withContext(other).toBe('none');
    }

    host.image.set(
      '/assets/custom-ion-icons/beanconqueror-preparation-sanremo-you.svg',
    );
    await render();
    expect(edge('img')).toBe('none');
  });

  it('keeps the measure of a sign: 28, and 44 on a large tile', async () => {
    host.icon.set('beanconqueror-nodo-coffee-bean');
    await render();
    expect(side('ion-icon')).toEqual([28, 28]);
    expect(getComputedStyle(find('ion-icon')).color).toBe('rgb(107, 83, 68)');

    host.size.set('edge');
    await render();
    expect(side('ion-icon')).toEqual([44, 44]);
  });

  it('shows a picture that is no drawing whole, off the edges of the tile and in its middle', async () => {
    host.image.set('/assets/img/water-presets/empirical-water-spring.png');
    host.size.set('edge');
    await render();

    const [picture, tile] = [box('img'), box('app-thumb')];
    expect(picture.width).toBeCloseTo(0.8 * 84, 1);
    expect(picture.height).toBeCloseTo(0.84 * 84, 1);
    expect(picture.left - tile.left).toBeCloseTo(tile.right - picture.right, 1);
    expect(picture.top - tile.top).toBeCloseTo(tile.bottom - picture.bottom, 1);
    expect(getComputedStyle(find('img')).objectFit).toBe('contain');
  });

  it('is coloured by the degree of roast, half degrees as the darker one', async () => {
    host.icon.set('beanconqueror-nodo-coffee-bean');
    const seen: string[][] = [];
    for (const roast of [0, 1, 2.5, 5]) {
      host.roast.set(roast);
      await render();
      seen.push([
        getComputedStyle(find('app-thumb')).backgroundColor,
        getComputedStyle(find('ion-icon')).color,
      ]);
    }

    expect(seen).toEqual([
      ['rgb(243, 233, 220)', 'rgb(107, 83, 68)'],
      ['rgb(217, 180, 138)', 'rgb(33, 25, 20)'],
      ['rgb(138, 90, 51)', 'rgb(255, 255, 255)'],
      ['rgb(53, 32, 15)', 'rgb(255, 255, 255)'],
    ]);
  });
});
