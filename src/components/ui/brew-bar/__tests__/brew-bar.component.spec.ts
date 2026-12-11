import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import {
  BrewBarAction,
  BrewBarButtons,
  BrewBarComponent,
  BrewBarStartLabel,
} from '../brew-bar.component';

@Component({
  imports: [BrewBarComponent],
  template: `<div [style.width.px]="width()">
    <app-brew-bar
      [buttons]="buttons()"
      [clock]="clock()"
      [ignored]="ignored()"
      [startLabel]="startLabel()"
      (pressed)="pressed.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly buttons = signal<BrewBarButtons>({
    phase: 'before',
    side: [],
    main: 'start',
  });
  public readonly clock = signal('0:24');
  public readonly ignored = signal(false);
  public readonly startLabel = signal<BrewBarStartLabel | undefined>(undefined);
  public readonly pressed: BrewBarAction[] = [];
}

describe('BrewBarComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function host(): HostComponent {
    return fixture.componentInstance;
  }

  function buttons(): HTMLButtonElement[] {
    return [...element().querySelectorAll('button')];
  }

  function names(): string[] {
    return buttons().map(
      (button) =>
        button.getAttribute('aria-label') ?? button.textContent.trim(),
    );
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    // The bar measures itself after rendering and may render again.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent, TranslateModule.forRoot()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      SAVE: 'Speichern',
      BREW_DATA_RATING: 'Bewertung',
      BREW_BAR: {
        NAME: 'Brühen',
        TARE: 'Tara',
        RESET: 'Zurücksetzen',
        RESUME: 'Weiter',
        START: 'Start',
        START_NOW: 'Jetzt starten',
        FINISH: 'Fertig',
      },
      SANREMO_START: 'Start {{place}}',
      SANREMO_START_SAID: 'Platz {{place}} starten',
      A11Y: {
        TARE_SCALE: 'Waage tarieren',
        IGNORE_SCALE_WEIGHT: 'Gewicht der Waage ignorieren',
        SET_BLOOM_TIME: 'Blooming-Zeit setzen',
        SET_FIRST_DRIP_TIME: 'Zeit des ersten Tropfens setzen',
        RESET_TIMER: 'Timer zurücksetzen',
        RESUME_TIMER: 'Timer fortsetzen',
        START_TIMER: 'Timer starten',
        START_LISTENING_TO_SCALE: 'Auf die Waage warten',
      },
    });
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('is the region "Brewing" with only "Start" before a brew', () => {
    const region = element().querySelector('[role="region"]');
    expect(region.getAttribute('aria-label')).toBe('Brühen');
    expect(names()).toEqual(['Timer starten']);
    expect(buttons()[0].textContent.trim()).toBe('Start');
  });

  it('names the start of a machine', async () => {
    host().startLabel.set({
      key: 'SANREMO_START',
      spokenKey: 'SANREMO_START_SAID',
      params: { place: 'P1' },
    });
    await settle();
    expect(names()).toEqual(['Platz P1 starten']);
    expect(buttons()[0].textContent.trim()).toBe('Start P1');
  });

  it('shows the words of the buttons beside the main button where they fit', async () => {
    host().buttons.set({ phase: 'before', side: ['tare'], main: 'start' });
    await settle();
    expect(names()).toEqual(['Waage tarieren', 'Timer starten']);
    const word = element().querySelector<HTMLElement>('.side .word');
    expect(word.textContent.trim()).toBe('Tara');
    expect(getComputedStyle(word).display).not.toBe('none');
  });

  it('keeps one line on a narrow screen: symbols with their names, then no clock', async () => {
    host().buttons.set({
      phase: 'running',
      side: ['tare', 'ignore', 'bloom', 'drip'],
      main: 'finish',
    });
    host().width.set(220);
    await settle();
    const line = element().querySelector<HTMLElement>('.line');
    expect(line.classList).toContain('no-words');
    expect(
      getComputedStyle(element().querySelector('.side .word')).display,
    ).toBe('none');
    expect(names().slice(0, 4)).toEqual([
      'Waage tarieren',
      'Gewicht der Waage ignorieren',
      'Blooming-Zeit setzen',
      'Zeit des ersten Tropfens setzen',
    ]);
    expect(line.classList).toContain('no-clock');
    expect(getComputedStyle(element().querySelector('.clock')).display).toBe(
      'none',
    );
  });

  it('shows the time in "Done" and says whether the weight is ignored', async () => {
    host().buttons.set({
      phase: 'running',
      side: ['ignore'],
      main: 'finish',
    });
    host().width.set(600);
    host().ignored.set(true);
    await settle();
    const [ignore, finish] = buttons();
    expect(ignore.getAttribute('aria-pressed')).toBe('true');
    expect(finish.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Fertig · 0:24',
    );
    expect(
      finish.querySelector('[aria-hidden="true"]').textContent.trim(),
    ).toBe('·');
  });

  it('reports a tap and moves the focus to "Done" after taking a time', async () => {
    host().buttons.set({
      phase: 'running',
      side: ['bloom'],
      main: 'finish',
    });
    await settle();
    const [bloom, finish] = buttons();
    bloom.focus();
    bloom.click();
    expect(host().pressed).toEqual(['bloom']);
    expect(document.activeElement).toBe(finish);
    finish.click();
    expect(host().pressed).toEqual(['bloom', 'finish']);
  });

  it('saves after "Done", with reset, resume and the rating beside it', async () => {
    host().buttons.set({
      phase: 'done',
      side: ['reset', 'resume', 'rate'],
      main: 'save',
    });
    await settle();
    expect(names()).toEqual([
      'Timer zurücksetzen',
      'Timer fortsetzen',
      'Bewertung',
      'Speichern',
    ]);
    buttons()[3].click();
    expect(host().pressed).toEqual(['save']);
  });

  it('waits for the scale and then starts at once', async () => {
    host().buttons.set({ phase: 'before', side: [], main: 'waitForScale' });
    await settle();
    expect(names()).toEqual(['Auf die Waage warten']);
    buttons()[0].click();
    host().buttons.set({ phase: 'waiting', side: [], main: 'startNow' });
    await settle();
    expect(names()).toEqual(['Jetzt starten']);
    buttons()[0].click();
    expect(host().pressed).toEqual(['waitForScale', 'startNow']);
  });
});
