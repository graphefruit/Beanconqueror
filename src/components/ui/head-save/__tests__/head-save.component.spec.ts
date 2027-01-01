import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { HeadSaveComponent } from '../head-save.component';

@Component({
  imports: [HeadSaveComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../../../../theme/bq-tokens.scss'],
  template: `<div class="bq-on-head" style="display: flex">
    <app-head-save
      [busy]="busy()"
      [done]="done()"
      [disabled]="disabled()"
      [label]="label()"
      [say]="say()"
      (save)="saves = saves + 1"
    />
  </div>`,
})
class HostComponent {
  public readonly busy = signal(false);
  public readonly done = signal(false);
  public readonly disabled = signal(false);
  public readonly label = signal('SAVE');
  public readonly say = signal('');
  public saves = 0;
}

describe('HeadSaveComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function key(): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('button');
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(TranslateService).setTranslation('en', {
      SAVE: 'Save',
      NEXT: 'Next',
      CONNECT: 'Next: connect',
    });
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement as HTMLElement);
    await render();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('is drawn 36 high in the red of an action and touched on 44', () => {
    const drawn = getComputedStyle(key(), '::before');

    expect(key().textContent.trim()).toBe('Save');
    expect(key().offsetHeight).toBe(44);
    expect(drawn.height).toBe('36px');
    expect(drawn.backgroundColor).toBe('rgb(199, 53, 69)');
    expect(getComputedStyle(key()).fontSize).toBe('15px');
  });

  it('saves once while it is busy, keeps its word and the focus', async () => {
    key().focus();
    key().click();
    host.busy.set(true);
    await render();
    key().click();

    expect(host.saves).toBe(1);
    expect(key().getAttribute('aria-busy')).toBe('true');
    expect(key().getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(key());
    expect(key().textContent.trim()).toBe('Save');

    // Saving failed: it can be pressed again.
    host.busy.set(false);
    await render();
    key().click();
    expect(host.saves).toBe(2);
    expect(key().hasAttribute('aria-busy')).toBeFalse();
  });

  it('shows a ring only once it takes longer than a second', async () => {
    expect(key().querySelector('.ring')).toBeNull();

    host.busy.set(true);
    await render();
    const ring = key().querySelector('.ring');

    expect(getComputedStyle(ring).opacity).toBe('0');
    expect(getComputedStyle(ring).animationDelay).toBe('1s');
  });

  it('shows a tick in place of its word while the form closes, as wide as before', async () => {
    const width = key().offsetWidth;
    host.done.set(true);
    await render();

    expect(key().querySelector('ion-icon')?.getAttribute('name')).toBe(
      'checkmark-outline',
    );
    expect(getComputedStyle(key().querySelector('.word')).opacity).toBe('0');
    expect(key().offsetWidth).toBe(width);
    key().click();
    expect(host.saves).toBe(0);
  });

  it('says more than its word where a step follows', async () => {
    host.label.set('NEXT');
    host.say.set('CONNECT');
    await render();

    expect(key().textContent.trim()).toBe('Next');
    expect(key().getAttribute('aria-label')).toBe('Next: connect');
  });

  it('has a spoken name that begins with the word on it, as voice control asks', async () => {
    const translate = TestBed.inject(TranslateService);
    host.label.set('NEXT');
    host.say.set('PREPARATION_FORM_SAVE_CONNECT');
    for (const [language, texts] of Object.entries({ de, en })) {
      translate.setTranslation(language, texts);
      translate.use(language);
      await render();

      const word = key().textContent.trim();
      expect(word).toBe(texts.NEXT);
      expect(key().getAttribute('aria-label')).toMatch(`^${word}\\b.+`);
    }
  });

  it('is off while something is missing', async () => {
    host.disabled.set(true);
    await render();

    expect(key().disabled).toBeTrue();
  });
});
