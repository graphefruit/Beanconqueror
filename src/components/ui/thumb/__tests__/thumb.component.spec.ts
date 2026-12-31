import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { UIFileHelper } from '../../../../services/uiFileHelper';
import { ThumbComponent } from '../thumb.component';

@Component({
  imports: [ThumbComponent],
  template: `<app-thumb [icon]="icon()" [image]="image()" [photo]="photo()" />`,
})
class HostComponent {
  public readonly icon = signal('beanconqueror-mill-hand');
  public readonly image = signal<string | undefined>(undefined);
  public readonly photo = signal<string | undefined>(undefined);
}

/** WCAG contrast of two `rgb(…)` colours. */
function contrast(one: string, other: string): number {
  const luminance = (colour: string) => {
    const [r, g, b] = (colour.match(/\d+/g) ?? []).slice(0, 3).map((part) => {
      const c = Number(part) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [dark, light] = [luminance(one), luminance(other)].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
}

describe('ThumbComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function thumb(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector('app-thumb');
  }

  async function settle(): Promise<void> {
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
    await settle();
  });

  it('is a sand tile of 40 with corners of 12, hidden from screen readers', () => {
    thumb().style.setProperty('--bq-radius-tile', '12px');
    const style = getComputedStyle(thumb());
    expect(style.width).toBe('40px');
    expect(style.height).toBe('40px');
    expect(style.borderRadius).toBe('12px');
    expect(style.backgroundColor).toBe('rgb(243, 233, 220)');
    expect(thumb().getAttribute('aria-hidden')).toBe('true');
  });

  it('draws in the light roles in either mode, never on a dark tile', () => {
    document.documentElement.style.setProperty('--il-kachel', '#3a2f26');
    document.documentElement.style.setProperty('--il-holz', '#d9a27a');
    try {
      const style = getComputedStyle(thumb());
      expect(style.backgroundColor).toBe('rgb(243, 233, 220)');
      expect(style.getPropertyValue('--il-holz').trim()).toBe('#b07a4f');
      expect(style.getPropertyValue('--il-metall-tief').trim()).toBe('#8c7a6b');
    } finally {
      document.documentElement.style.removeProperty('--il-kachel');
      document.documentElement.style.removeProperty('--il-holz');
    }
  });

  it('edges every drawing 3:1 off the sand, in either mode, as its light parts vanish on it', () => {
    // The dark tokens of the app, which the tile must not take.
    document.documentElement.style.setProperty('--il-kante', '#c2af9c');
    try {
      const icon = getComputedStyle(thumb().querySelector('ion-icon'));
      const edges = [...icon.filter.matchAll(/drop-shadow\((rgb\([^)]*\))/g)];
      expect(edges.length).toBe(4);
      const tile = getComputedStyle(thumb()).backgroundColor;
      for (const [, edge] of edges) {
        expect(contrast(edge, tile)).toBeGreaterThanOrEqual(3);
      }
    } finally {
      document.documentElement.style.removeProperty('--il-kante');
    }
  });

  it('draws an outline in ink on the sand, also where the icons around it are light', () => {
    // As app.scss colours every icon, with the light icons of dark mode.
    const style = document.createElement('style');
    style.textContent = 'ion-icon { color: var(--beanconqueror-icon-color); }';
    document.head.append(style);
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--beanconqueror-icon-color', 'rgb(234, 217, 196)');
    host.style.color = 'rgb(255, 255, 255)';
    try {
      expect(getComputedStyle(thumb().querySelector('ion-icon')).color).toBe(
        'rgb(33, 25, 20)',
      );
    } finally {
      style.remove();
    }
  });

  it('shows an outline at 24 without the edge of a drawing', async () => {
    const shown = () => {
      const { width, height, filter } = getComputedStyle(
        thumb().querySelector('ion-icon'),
      );
      return { width, height, isEdged: filter !== 'none' };
    };
    expect(shown()).toEqual({ width: '34px', height: '34px', isEdged: true });

    fixture.componentInstance.icon.set('beanconqueror-nodo-droplet');
    await settle();

    expect(shown()).toEqual({ width: '24px', height: '24px', isEdged: false });
  });

  it('shows the drawing, and the photo over it when there is one', async () => {
    expect(thumb().querySelector('ion-icon').getAttribute('name')).toBe(
      'beanconqueror-mill-hand',
    );
    expect(thumb().querySelector('async-image')).toBeNull();

    fixture.componentInstance.photo.set('mill.jpg');
    await settle();

    const photo = thumb().querySelector('async-image');
    expect(photo).not.toBeNull();
    expect(getComputedStyle(photo).position).toBe('absolute');
    // The drawing stays below: it shows while the photo loads or fails.
    expect(thumb().querySelector('ion-icon')).not.toBeNull();
  });

  it('fills the tile with a picture of the app, over the drawing', async () => {
    expect(thumb().querySelector('img')).toBeNull();

    fixture.componentInstance.image.set(
      'assets/img/water-presets/empirical-water-spring.png',
    );
    await settle();

    const image = thumb().querySelector('img');
    expect(image.getAttribute('src')).toBe(
      'assets/img/water-presets/empirical-water-spring.png',
    );
    expect(image.alt).toBe('');
    expect(getComputedStyle(image).position).toBe('absolute');
    expect(thumb().querySelector('ion-icon')).not.toBeNull();
  });

  it('shows a picture of the app whole on the tile, and the drawing only until it has loaded', async () => {
    fixture.componentInstance.image.set(
      'assets/custom-ion-icons/beanconqueror-preparation-xenia.svg',
    );
    await settle();

    const image = thumb().querySelector('img');
    const style = getComputedStyle(image);
    expect([style.width, style.height, style.objectFit]).toEqual([
      '40px',
      '40px',
      'contain',
    ]);
    // A photo of a machine is cut out: the drawing would show through it.
    const drawing = thumb().querySelector('ion-icon');
    expect(getComputedStyle(drawing).visibility).toBe('visible');
    image.dispatchEvent(new Event('load'));
    await settle();
    expect(getComputedStyle(drawing).visibility).toBe('hidden');

    // Another picture shows the drawing again until it has loaded.
    fixture.componentInstance.image.set(
      'assets/custom-ion-icons/beanconqueror-preparation-move2.svg',
    );
    await settle();
    expect(getComputedStyle(drawing).visibility).toBe('visible');
  });
});
