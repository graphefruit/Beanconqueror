import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { Box } from '../../brew-chart-port';
import {
  FOLLOW_MS,
  GraphMarkButtonComponent,
} from '../graph-mark-button.component';

describe('GraphMarkButtonComponent', () => {
  let fixture: ComponentFixture<GraphMarkButtonComponent>;
  let box: Box | null;
  let locate: jasmine.Spy<() => Box | null>;
  let pressed: Event[];

  const button = (): HTMLButtonElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector('button');

  /** One step of the button's clock, then a check of the view. */
  const step = (): void => {
    jasmine.clock().tick(FOLLOW_MS);
    fixture.detectChanges();
  };

  beforeEach(() => {
    jasmine.clock().install();
    box = { x: 30, y: 4, w: 120, h: 44 };
    locate = jasmine.createSpy('locate').and.callFake(() => box);
    pressed = [];
    fixture = TestBed.createComponent(GraphMarkButtonComponent);
    fixture.componentRef.setInput('name', 'First drip time 0:07, change');
    fixture.componentRef.setInput('locate', locate);
    fixture.componentInstance.pressed.subscribe((event) => pressed.push(event));
    fixture.detectChanges();
    step();
  });

  afterEach(() => jasmine.clock().uninstall());

  it('is a named button that lies on the tap box of its mark, also without the focus', () => {
    expect(button().type).toBe('button');
    expect(button().getAttribute('aria-label')).toBe(
      'First drip time 0:07, change',
    );
    expect(document.activeElement).not.toBe(button());
    expect(button().style.left).toBe('30px');
    expect(button().style.top).toBe('4px');
    expect(button().style.width).toBe('120px');
    expect(button().style.height).toBe('44px');
  });

  it('cannot be seen without the focus, so the canvas label is all there is to see', () => {
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    const style = getComputedStyle(button());
    expect(style.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(style.outlineStyle).toBe('none');
    expect(style.borderTopWidth).toBe('0px');
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('follows its mark at most once per FOLLOW_MS, never faster', () => {
    locate.calls.reset();
    box = { x: 10, y: 4, w: 120, h: 44 };
    jasmine.clock().tick(FOLLOW_MS - 1);
    fixture.detectChanges();
    expect(locate).not.toHaveBeenCalled();
    expect(button().style.left).toBe('30px');

    jasmine.clock().tick(1);
    fixture.detectChanges();
    expect(button().style.left).toBe('10px');

    jasmine.clock().tick(10 * FOLLOW_MS);
    expect(locate.calls.count()).toBe(11);
  });

  it('keeps its element while the mark stays where it is', () => {
    const before = button();
    box = { ...box };
    step();
    expect(button()).toBe(before);
    expect(button().style.left).toBe('30px');
  });

  it('is not there while its mark is not drawn', () => {
    box = null;
    step();
    expect(button()).toBeNull();
  });

  it('stops following once it is gone', () => {
    fixture.destroy();
    locate.calls.reset();
    jasmine.clock().tick(5 * FOLLOW_MS);
    expect(locate).not.toHaveBeenCalled();
  });

  it('reports a press', () => {
    button().click();
    expect(pressed.length).toBe(1);
  });
});
