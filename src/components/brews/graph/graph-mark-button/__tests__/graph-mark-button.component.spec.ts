import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { Box } from '../../brew-chart-port';
import {
  FOLLOW_MS,
  GraphMarkButtonComponent,
} from '../graph-mark-button.component';

describe('GraphMarkButtonComponent', () => {
  let fixture: ComponentFixture<GraphMarkButtonComponent>;
  let box: Box | null;
  let pressed: Event[];

  const button = (): HTMLButtonElement =>
    (fixture.nativeElement as HTMLElement).querySelector('button');

  beforeEach(() => {
    box = { x: 30, y: 4, w: 120, h: 44 };
    pressed = [];
    fixture = TestBed.createComponent(GraphMarkButtonComponent);
    fixture.componentRef.setInput('name', 'First drip time 0:07, change');
    fixture.componentRef.setInput('locate', () => box);
    fixture.componentInstance.pressed.subscribe((event) => pressed.push(event));
    fixture.detectChanges();
  });

  it('is a named button that is not seen until it has the focus', () => {
    expect(button().type).toBe('button');
    expect(button().getAttribute('aria-label')).toBe(
      'First drip time 0:07, change',
    );
    expect(button().classList).not.toContain('placed');
  });

  it('lies on the label of the mark while it has the focus', () => {
    button().dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(button().classList).toContain('placed');
    expect(button().style.left).toBe('30px');
    expect(button().style.top).toBe('4px');
    expect(button().style.width).toBe('120px');
    expect(button().style.height).toBe('44px');

    button().dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(button().classList).not.toContain('placed');
  });

  describe('while the graph moves the label', () => {
    beforeEach(() => jasmine.clock().install());
    afterEach(() => jasmine.clock().uninstall());

    it('follows it, a few times a second, as long as it has the focus', () => {
      button().dispatchEvent(new FocusEvent('focus'));
      box = { x: 10, y: 4, w: 120, h: 44 };
      jasmine.clock().tick(FOLLOW_MS);
      fixture.detectChanges();
      expect(button().style.left).toBe('10px');

      button().dispatchEvent(new FocusEvent('blur'));
      box = { x: 0, y: 4, w: 120, h: 44 };
      const locate = jasmine.createSpy('locate').and.returnValue(box);
      fixture.componentRef.setInput('locate', locate);
      jasmine.clock().tick(5 * FOLLOW_MS);
      expect(locate).not.toHaveBeenCalled();
    });

    it('stops following once it is gone', () => {
      button().dispatchEvent(new FocusEvent('focus'));
      const locate = jasmine.createSpy('locate').and.returnValue(box);
      fixture.componentRef.setInput('locate', locate);
      fixture.destroy();
      jasmine.clock().tick(5 * FOLLOW_MS);
      expect(locate).not.toHaveBeenCalled();
    });
  });

  it('stays hidden with the focus while the mark is not drawn', () => {
    box = null;
    button().dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(button().classList).not.toContain('placed');
  });

  it('reports a press', () => {
    button().click();
    expect(pressed.length).toBe(1);
  });
});
