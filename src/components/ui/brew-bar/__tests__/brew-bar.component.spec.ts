import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import {
  BrewBarAction,
  BrewBarButtons,
} from '../../../../interfaces/brew/brew-bar';
import { BrewBarComponent } from '../brew-bar.component';

@Component({
  imports: [BrewBarComponent],
  template: `<div [style.width.px]="width()">
    <app-brew-bar
      [buttons]="buttons()"
      [clock]="clock()"
      [ignored]="ignored()"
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
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      SAVE: 'Speichern',
      BREW_DATA_RATING: 'Bewertung',
      BREW_BAR: {
        NAME: 'Brühen',
        TARE: 'Tara',
        TARE_NAME: 'Tara, Waage tarieren',
        RESET: 'Zurücksetzen',
        RESUME: 'Fortsetzen',
        START: 'Start',
        START_NOW: 'Jetzt starten',
        WAIT_FOR_MACHINE: 'Auf die Maschine warten',
        WAIT_FOR_MACHINE_SPOKEN: 'Auf die Maschine warten, {{machine}}',
        WAIT_SHORT: 'Warten',
        STOP_WAITING: 'Warten beenden',
        STOP_WAITING_SHORT: 'Beenden',
        FINISH: 'Fertig',
      },
      SHOT_IMPORT: { TITLE: 'Brühung importieren' },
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
    host().buttons.set({
      phase: 'before',
      side: [],
      main: 'start',
      mainLabel: {
        key: 'SANREMO_START',
        spokenKey: 'SANREMO_START_SAID',
        params: { place: 'P1' },
      },
    });
    await settle();
    expect(names()).toEqual(['Platz P1 starten']);
    expect(buttons()[0].textContent.trim()).toBe('Start P1');
  });

  it('shows the words of the buttons beside the main button where they fit', async () => {
    host().buttons.set({ phase: 'before', side: ['tare'], main: 'start' });
    await settle();
    expect(names()).toEqual(['Tara, Waage tarieren', 'Timer starten']);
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
      'Tara, Waage tarieren',
      'Gewicht der Waage ignorieren',
      'Blooming-Zeit setzen',
      'Zeit des ersten Tropfens setzen',
    ]);
    expect(line.classList).toContain('short-main');
    expect(getComputedStyle(element().querySelector('.clock')).display).toBe(
      'none',
    );
  });

  it('says a long action in one word on a narrow screen, with its full name', async () => {
    const shown = () => buttons().at(-1).innerText.replace(/\s+/g, ' ').trim();
    host().buttons.set({
      phase: 'before',
      side: ['tare'],
      main: 'waitForMachine',
      mainLabel: { params: { machine: 'Sanremo YOU' } },
    });
    host().width.set(480);
    await settle();
    expect(shown()).toBe('Auf die Maschine warten');
    expect(names()[1]).toBe('Auf die Maschine warten, Sanremo YOU');

    host().width.set(180);
    await settle();
    expect(shown()).toBe('Warten');
    expect(names()[1]).toBe('Auf die Maschine warten, Sanremo YOU');

    host().buttons.set({
      phase: 'waiting',
      side: ['tare', 'timer'],
      main: 'stopWaiting',
    });
    await settle();
    expect(shown()).toBe('Beenden');
    expect(names()[2]).toBe('Warten beenden');

    host().buttons.set({
      phase: 'waiting',
      side: ['tare', 'stopWaiting'],
      main: 'startNow',
    });
    host().width.set(160);
    await settle();
    expect(shown()).toBe('Start');
    expect(names()[2]).toBe('Jetzt starten');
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
    const dot = finish.querySelector('[aria-hidden="true"]');
    expect(dot.textContent.trim()).toBe('·');
    // Without the dot, which is not read out, word and time stay apart.
    dot.remove();
    expect(finish.textContent.replace(/\s+/g, ' ').trim()).toBe('Fertig 0:24');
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

  for (const side of [
    'drip',
    'reset',
    'resume',
    'timer',
    'waitForScale',
    'stopWaiting',
  ] as const) {
    it(`moves the focus to the main button after "${side}", which goes away with its tap`, async () => {
      host().buttons.set({ phase: 'done', side: [side], main: 'save' });
      await settle();
      const [button, main] = buttons();
      button.focus();
      button.click();
      expect(host().pressed).toEqual([side]);
      expect(document.activeElement).toBe(main);
    });
  }

  it('leaves the focus on a button that stays, and to the rating it leads to', async () => {
    for (const side of ['tare', 'ignore', 'rate'] as const) {
      host().buttons.set({ phase: 'done', side: [side], main: 'save' });
      await settle();
      const [button] = buttons();
      button.focus();
      button.click();
      expect(document.activeElement).withContext(side).toBe(button);
    }
  });

  it('keeps the focus on the main button when it does something else', async () => {
    buttons()[0].focus();
    for (const main of ['finish', 'save', 'start'] as const) {
      host().buttons.set({ phase: 'running', side: ['tare'], main });
      await settle();
      expect(document.activeElement).withContext(main).toBe(buttons()[1]);
    }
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

  it('imports a shot as the main button, the timer beside it', async () => {
    host().buttons.set({ phase: 'before', side: ['timer'], main: 'import' });
    await settle();
    expect(names()).toEqual(['Timer starten', 'Brühung importieren']);
    expect(buttons()[1].getAttribute('aria-haspopup')).toBe('dialog');
    buttons()[1].click();
    buttons()[0].click();
    expect(host().pressed).toEqual(['import', 'timer']);
  });

  it('waits for the scale and then starts at once', async () => {
    host().buttons.set({ phase: 'before', side: [], main: 'waitForScale' });
    await settle();
    expect(names()).toEqual(['Auf die Waage warten']);
    buttons()[0].click();
    host().buttons.set({
      phase: 'waiting',
      side: ['stopWaiting'],
      main: 'startNow',
    });
    await settle();
    expect(names()).toEqual(['Warten beenden', 'Jetzt starten']);
    buttons()[1].click();
    expect(host().pressed).toEqual(['waitForScale', 'startNow']);
  });

  it('skips layout overflow checks on same-length clock ticks and re-checks when clock length grows', async () => {
    host().buttons.set({ phase: 'running', side: ['bloom'], main: 'finish' });
    host().clock.set('0:01');
    await settle();

    const line = (fixture.nativeElement as HTMLElement).querySelector('.line');
    const removeSpy = spyOn(line.classList, 'remove').and.callThrough();

    host().clock.set('0:02');
    await settle();
    host().clock.set('0:03');
    await settle();
    expect(removeSpy).not.toHaveBeenCalled();

    host().clock.set('10:00');
    await settle();
    expect(removeSpy).toHaveBeenCalled();
  });
});

/**
 * Voice control taps a button by the word it shows, so the name of every
 * button beside the main button contains its word (WCAG 2.5.3), in the
 * texts the app ships.
 */
describe('BrewBarComponent names in the shipped texts', () => {
  for (const [language, texts] of [
    ['de', de],
    ['en', en],
  ] as const) {
    it(`contains the visible word in each name (${language})`, async () => {
      TestBed.configureTestingModule({
        imports: [HostComponent],
        providers: [provideTranslateService()],
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation(language, texts);
      translate.use(language);
      const fixture = TestBed.createComponent(HostComponent);
      fixture.componentInstance.width.set(2000);
      fixture.componentInstance.buttons.set({
        phase: 'done',
        side: [
          'tare',
          'ignore',
          'bloom',
          'drip',
          'reset',
          'resume',
          'rate',
          'timer',
          'waitForScale',
          'stopWaiting',
        ],
        main: 'save',
      });
      fixture.detectChanges();
      await fixture.whenStable();
      const sides = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll('.side'),
      ];
      expect(sides.length).toBe(10);
      for (const side of sides) {
        const word = side.querySelector('.word').textContent.trim();
        const name = side.getAttribute('aria-label');
        expect(name.toLowerCase())
          .withContext(`${word} / ${name}`)
          .toContain(word.toLowerCase());
      }
    });
  }
});
