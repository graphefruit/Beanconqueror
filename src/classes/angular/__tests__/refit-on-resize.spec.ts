import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

// The element must be in the document for its size to be observed.

import { refitOnResize } from '../refit-on-resize';

@Component({
  template: `<div #box [style.width.px]="width()"></div>`,
})
class BoxComponent {
  public readonly width = signal(100);
  public readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  public fits = 0;

  public constructor() {
    refitOnResize(this.box, () => this.fits++);
  }
}

async function frame(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

describe('refitOnResize', () => {
  it('fits again when the width of the element changes, not otherwise', async () => {
    const fixture = TestBed.createComponent(BoxComponent);
    await fixture.whenStable();
    await frame();
    const before = fixture.componentInstance.fits;

    await frame();
    expect(fixture.componentInstance.fits).toBe(before);

    fixture.componentInstance.width.set(200);
    await fixture.whenStable();
    for (let i = 0; i < 10 && fixture.componentInstance.fits === before; i++) {
      await frame();
    }
    expect(fixture.componentInstance.fits).toBe(before + 1);

    fixture.destroy();
  });
});
