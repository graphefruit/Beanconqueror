import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { accessibleName } from '../../../../test-utils/accessible-name';
import { SheetKey, SheetKeysComponent } from '../sheet-keys.component';

type Press = 'remove' | 'another' | 'take';

/** With the tokens of the app, as the measures of the keys are what counts. */
@Component({
  imports: [SheetKeysComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `
    <div class="content" style="height: 100px; overflow: auto">
      <p [style.height.px]="height()">Kiambu AA</p>
      <span #end></span>
    </div>
    <app-sheet-keys
      [keys]="keys()"
      [below]="end"
      (pressed)="pressed.push($event)"
    />
  `,
})
class HostComponent {
  public readonly height = signal(40);
  public readonly keys = signal<readonly SheetKey<Press>[]>([
    { press: 'remove', text: 'Entfernen', said: 'Guji Natural entfernen' },
    { press: 'another', text: 'Weitere Bohne', icon: 'add-outline' },
  ]);
  public readonly pressed: Press[] = [];
}

describe('SheetKeysComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  const page = () => fixture.nativeElement as HTMLElement;
  const foot = () => page().querySelector('app-sheet-keys');
  const buttons = () => [...foot().querySelectorAll('button')];
  /** What an observer tells comes with real frames. */
  const isLined = async (wanted: boolean) => {
    for (let i = 0; i < 60; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await fixture.whenStable();
      if (foot().classList.contains('more') === wanted) {
        return true;
      }
    }
    return false;
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    page().style.cssText = 'display: block; width: 390px';
    document.body.append(page());
    await fixture.whenStable();
  });

  afterEach(() => page().remove());

  it('are named by their words, or by more than these', () => {
    const names = buttons().map(
      (key) => key.getAttribute('aria-label') ?? accessibleName(key),
    );

    expect(names).toEqual(['Guji Natural entfernen', 'Weitere Bohne']);
  });

  it('tell which one was pressed', () => {
    buttons()[1].click();
    buttons()[0].click();

    expect(fixture.componentInstance.pressed).toEqual(['another', 'remove']);
  });

  it('stand side by side, as wide as each other and high enough to be touched', () => {
    const [remove, another] = buttons().map((key) =>
      key.getBoundingClientRect(),
    );

    expect(remove.top).toBe(another.top);
    expect(remove.width).toBeCloseTo(another.width, 0);
    expect(remove.height).toBe(48);
    expect(another.left - remove.right).toBe(8);
  });

  it('stand below each other where they do not fit', async () => {
    page().style.width = '200px';
    await fixture.whenStable();

    const [remove, another] = buttons().map((key) =>
      key.getBoundingClientRect(),
    );
    expect(another.top).toBeGreaterThan(remove.bottom);
  });

  it('let the one that the sheet is there for stand out', async () => {
    fixture.componentInstance.keys.set([
      { press: 'take', text: 'Übernehmen', isMain: true },
    ]);
    await fixture.whenStable();

    const { backgroundColor } = getComputedStyle(buttons()[0]);
    expect(buttons()[0].classList).toContain('main');
    expect(backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  });

  it('can wait for something to do: one is found and says so, but does nothing yet', async () => {
    const { keys, pressed } = fixture.componentInstance;
    const TAKE = { press: 'take', text: 'Übernehmen', isMain: true } as const;
    keys.set([{ ...TAKE, isWaiting: true }]);
    await fixture.whenStable();
    const [take] = buttons();

    expect(take.ariaDisabled).toBe('true');
    expect(take.disabled).toBeFalse();
    expect(Number(getComputedStyle(take).opacity)).toBeLessThan(1);
    take.click();
    expect(pressed).toEqual([]);

    keys.set([TAKE]);
    await fixture.whenStable();
    expect(take.ariaDisabled).toBeNull();
    take.click();
    expect(pressed).toEqual(['take']);
  });

  it('have a line above them only while more of the sheet lies below', async () => {
    expect(await isLined(false)).toBeTrue();

    fixture.componentInstance.height.set(400);
    expect(await isLined(true))
      .withContext('goes on')
      .toBeTrue();

    const content = page().querySelector('.content');
    content.scrollTop = content.scrollHeight;
    expect(await isLined(false))
      .withContext('at its end')
      .toBeTrue();
  });
});
