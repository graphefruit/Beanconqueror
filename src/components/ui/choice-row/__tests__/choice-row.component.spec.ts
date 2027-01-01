import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ChoiceRowComponent } from '../choice-row.component';

@Component({
  imports: [ChoiceRowComponent],
  template: `<app-choice-row
      controlId="general.dateFormat"
      label="Date format"
      [valueLabel]="value()"
      [description]="description()"
      [describedFrom]="warning()"
      [said]="said()"
      [code]="code()"
      [action]="action()"
      actionName="Brew, Portion 2, K1-2"
      (opened)="opened = opened + 1"
      (act)="acted = acted + 1"
    />
    <p id="warning">Lowering hides ratings.</p>`,
})
class HostComponent {
  public readonly value = signal('YYYY-MM-DD');
  public readonly description = signal('');
  public readonly warning = signal<string | null>(null);
  public readonly said = signal('');
  public readonly code = signal(false);
  public readonly action = signal('');
  public opened = 0;
  public acted = 0;
}

describe('ChoiceRowComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function button(): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('button');
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('is a native button named with the setting and its value', () => {
    expect(button().type).toBe('button');
    expect(button().id).toBe('general.dateFormat');
    expect(button().getAttribute('aria-label')).toBe('Date format, YYYY-MM-DD');
    expect(button().getAttribute('aria-haspopup')).toBe('dialog');
    expect(button().getAttribute('aria-describedby')).toBeNull();
    expect(button().querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('shows the words it is named with, so speech input finds it', async () => {
    fixture.componentInstance.description.set('As on the brew card');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(button().textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Date format YYYY-MM-DD',
    );
  });

  for (const [card, tag, name] of [
    ['a card of settings', 'app-section-card', ''],
    ['rows folded under a head', 'div', 'bq-fold'],
  ]) {
    it(`sets the value below the name at large text in ${card}, the arrow behind it`, () => {
      const around = document.createElement(tag);
      around.className = name;
      around.style.cssText = 'display: block; width: 320px';
      around.append(fixture.nativeElement as HTMLElement);
      document.body.append(around);
      const box = (part: string) =>
        button().querySelector(part).getBoundingClientRect();
      expect(box('.value').top).toBeLessThan(box('.label').bottom);

      around.classList.add('bq-large');

      expect(box('.value').top).toBeGreaterThanOrEqual(box('.label').bottom);
      expect(box('.value').left).toBe(box('.label').left);
      expect(box('svg').left - box('.value').right).toBeLessThan(13);
      around.remove();
    });
  }

  it('has a name as strong as those of the other rows in a card and under a head', () => {
    const weight = (name: string) => {
      const around = document.createElement('div');
      around.className = name;
      around.append(fixture.nativeElement as HTMLElement);
      document.body.append(around);
      const { fontWeight } = getComputedStyle(button().querySelector('.label'));
      around.remove();
      return fontWeight;
    };
    expect(['', 'bq-section-card', 'bq-fold'].map(weight)).toEqual([
      '400',
      '500',
      '500',
    ]);
  });

  it('follows the chosen value', async () => {
    fixture.componentInstance.value.set('DD.MM.YYYY');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(button().getAttribute('aria-label')).toBe('Date format, DD.MM.YYYY');
    expect(button().querySelector('.value')?.textContent).toBe('DD.MM.YYYY');
  });

  it('shows a value typed exactly as shown, such as a model name, in a monospace font', async () => {
    const value = () => button().querySelector('.value');
    expect(getComputedStyle(value()).fontFamily).not.toContain('monospace');

    fixture.componentInstance.code.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(value().classList).toContain('code');
  });

  it('is named as said when the shown words read badly aloud', async () => {
    fixture.componentInstance.said.set('Date format, year, month, day');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(button().getAttribute('aria-label')).toBe(
      'Date format, year, month, day',
    );
  });

  it('is described by its quiet line and a further text', async () => {
    fixture.componentInstance.description.set('As on the brew card');
    fixture.componentInstance.warning.set('warning');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(button().getAttribute('aria-describedby')).toBe(
      'general.dateFormat-description warning',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[id="general.dateFormat-description"]',
      )?.textContent,
    ).toContain('As on the brew card');
  });

  it('reports a tap, so the page opens the choice', () => {
    button().click();
    expect(fixture.componentInstance.opened).toBe(1);
  });

  it('reports a tap on its quiet line as well', async () => {
    fixture.componentInstance.description.set('As on the brew card');
    fixture.detectChanges();
    await fixture.whenStable();

    const line = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('.description');
    // Hit testing finds only what is in the viewport; the dots of the specs
    // run before push the fixture further down the page with every spec.
    line.scrollIntoView();
    const { x, y, width, height } = line.getBoundingClientRect();
    (
      document.elementFromPoint(x + width / 2, y + height / 2) as HTMLElement
    ).click();
    expect(fixture.componentInstance.opened).toBe(1);
  });

  describe('with a button at the end', () => {
    function buttons(): HTMLButtonElement[] {
      return [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
      ];
    }

    it('has none without an action', () => {
      expect(buttons().length).toBe(1);
    });

    it('follows the row, named with what it acts on', async () => {
      fixture.componentInstance.action.set('Brew');
      fixture.detectChanges();
      await fixture.whenStable();

      const [row, act] = buttons();
      expect(row).toBe(button());
      expect(act.type).toBe('button');
      expect(act.textContent?.trim()).toBe('Brew');
      expect(act.getAttribute('aria-label')).toBe('Brew, Portion 2, K1-2');
    });

    it('looks like the words of an opened card, 15 on 1.2 and 44 high', async () => {
      fixture.componentInstance.action.set('Brew');
      fixture.detectChanges();
      await fixture.whenStable();

      const act = buttons()[1];
      act.style.setProperty('--bq-touch-target', '44px');
      act.style.setProperty('--bq-type-group', '15px');
      const style = getComputedStyle(act);
      expect(style.fontSize).toBe('15px');
      expect(style.lineHeight).toBe('18px');
      expect(style.fontWeight).toBe('600');
      expect(act.getBoundingClientRect().height).toBe(44);
    });

    it('takes its own tap, above the row that opens the choice', async () => {
      fixture.componentInstance.action.set('Brew');
      fixture.detectChanges();
      await fixture.whenStable();

      const act = buttons()[1];
      act.scrollIntoView();
      const { x, y, width, height } = act.getBoundingClientRect();
      (
        document.elementFromPoint(x + width / 2, y + height / 2) as HTMLElement
      ).click();
      expect(fixture.componentInstance.acted).toBe(1);
      expect(fixture.componentInstance.opened).toBe(0);
    });
  });
});
