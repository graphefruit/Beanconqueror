import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { CardAction, CardActionsComponent } from '../card-actions.component';

@Component({
  imports: [CardActionsComponent],
  template: `<app-card-actions
    [actions]="actions()"
    name="Niche Zero"
    [menuOpen]="open()"
    (action)="chosen.push($event)"
    (more)="more = more + 1"
  />`,
})
class HostComponent {
  public readonly actions = signal<readonly CardAction[]>([
    { id: 'edit', label: 'EDIT' },
    { id: 'detail', label: 'DETAIL' },
  ]);
  public readonly open = signal(false);
  public readonly chosen: string[] = [];
  public more = 0;
}

describe('CardActionsComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function buttons(): HTMLButtonElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ];
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      EDIT: 'Bearbeiten',
      DETAIL: 'Details',
      ACTION_BAR_LABEL: 'Aktionen für {{name}}',
      A11Y: { OPTIONS_FOR: 'Weitere Aktionen für {{name}}' },
    });
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('shows its actions as words and "…" as a round button named for the entry', () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="group"]',
    );
    expect(group.getAttribute('aria-label')).toBe('Aktionen für Niche Zero');
    expect(buttons().map((button) => button.textContent.trim())).toEqual([
      'Bearbeiten',
      'Details',
      '',
    ]);
    expect(buttons().map((button) => button.className)).toEqual([
      'pill',
      'pill',
      'more',
    ]);
    const more = buttons()[2];
    expect(more.getAttribute('aria-label')).toBe(
      'Weitere Aktionen für Niche Zero',
    );
    expect(more.getAttribute('aria-haspopup')).toBe('dialog');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(more.querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('reports the action chosen and "…"', () => {
    buttons()[1].click();
    buttons()[2].click();
    expect(fixture.componentInstance.chosen).toEqual(['detail']);
    expect(fixture.componentInstance.more).toBe(1);

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(buttons()[2].getAttribute('aria-expanded')).toBe('true');
  });

  describe('never leaves "…" alone in a line', () => {
    const LONG = 'Wiederholungsbrühung mit allen Werten';

    /** The boxes of the buttons once the bar is `width` wide. */
    async function at(width: number): Promise<DOMRect[]> {
      const bar = (fixture.nativeElement as HTMLElement).querySelector(
        '.actions',
      ) as HTMLElement;
      bar.style.width = `${width}px`;
      await fixture.whenStable();
      return buttons().map((button) => button.getBoundingClientRect());
    }

    /** Whether two boxes stand in one line. */
    function together(one: DOMRect, other: DOMRect): boolean {
      return one.top < other.bottom && other.top < one.bottom;
    }

    beforeEach(() => {
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.fontSize = '16px';
      // The spacing tokens of the app, which unit tests do not load.
      for (const [step, px] of [
        [1, 4],
        [2, 8],
        [4, 16],
      ]) {
        host.style.setProperty(`--bq-space-${step}`, `${px}px`);
      }
    });

    it('takes the main action along when "…" does not fit', async () => {
      // The brew card at 320 and normal text.
      fixture.componentInstance.actions.set([
        { id: 'edit', label: 'EDIT' },
        { id: 'repeat', label: 'Wiederholen' },
      ]);
      fixture.detectChanges();
      const [edit, main] = await at(1000);
      // Edit and the main action fit, "…" does not.
      const [first, second, more] = await at(
        Math.ceil(edit.width + 8 + main.width + 20),
      );

      expect(together(first, second)).toBeFalse();
      expect(together(second, more)).toBeTrue();
      expect(more.left).toBeGreaterThan(second.right);
    });

    it('keeps all in one line when they fit', async () => {
      const [edit, main, more] = await at(1000);

      expect(together(edit, main)).toBeTrue();
      expect(together(main, more)).toBeTrue();
    });

    it('wraps the words of a long main action beside "…"', async () => {
      fixture.componentInstance.actions.set([
        { id: 'edit', label: 'EDIT' },
        { id: 'detail', label: LONG },
      ]);
      fixture.detectChanges();
      const [, main, more] = await at(200);
      const bar = (fixture.nativeElement as HTMLElement)
        .querySelector('.actions')
        .getBoundingClientRect();

      expect(together(main, more)).toBeTrue();
      expect(more.right).toBeLessThanOrEqual(bar.right + 0.5);
    });
  });

  it('keeps "…" round at large text: 40 × 40, its dots at most 1.5 times (V5 T13, O10)', async () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.fontSize = '32px';
    document.documentElement.style.fontSize = '32px';
    try {
      await fixture.whenStable();
      const more = buttons()[2];
      const box = more.getBoundingClientRect();
      expect([box.width, box.height]).toEqual([40, 40]);
      expect(getComputedStyle(more.querySelector('ion-icon')).fontSize).toBe(
        '33px',
      );
    } finally {
      document.documentElement.style.removeProperty('font-size');
    }
  });
});
