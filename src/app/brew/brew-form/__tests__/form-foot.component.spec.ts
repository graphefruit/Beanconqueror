import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import english from '../../../../assets/i18n/en.json';
import type {
  BrewBarAction,
  BrewBarButtons,
} from '../../../../interfaces/brew/brew-bar';
import { tap } from '../../../../test-utils/tap';
import { FormFootComponent } from '../form-foot.component';
import type { Told } from '../told';

describe('the foot of the form', () => {
  const tapped = async (
    bar: Pick<BrewBarButtons, 'phase' | 'side' | 'main'> &
      Partial<BrewBarButtons>,
    button: BrewBarAction,
  ): Promise<Told[]> => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(FormFootComponent);
    fixture.componentRef.setInput('bar', bar);
    const told: Told[] = [];
    fixture.componentInstance.told.subscribe((one) => told.push(one));
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLElement>(`[data-action="${button}"]`)?.click();
    return told;
  };

  it('asks the session for what that can do', async () => {
    expect(
      await tapped({ phase: 'before', side: ['tare'], main: 'start' }, 'tare'),
    ).toEqual([{ do: 'press', action: 'tare' }]);
    TestBed.resetTestingModule();
    expect(
      await tapped({ phase: 'running', side: [], main: 'finish' }, 'finish'),
    ).toEqual([{ do: 'press', action: 'finish' }]);
  });

  it('asks the form to save, or to show the shots of the machine', async () => {
    expect(
      await tapped({ phase: 'done', side: [], main: 'save' }, 'save'),
    ).toEqual([{ do: 'save' }]);
    TestBed.resetTestingModule();
    expect(
      await tapped({ phase: 'before', side: [], main: 'import' }, 'import'),
    ).toEqual([{ do: 'open', sheet: 'import' }]);
  });

  it('leads from the time of a mark to its correction', async () => {
    expect(
      await tapped(
        {
          phase: 'running',
          side: ['drip'],
          main: 'finish',
          times: { drip: '0:06' },
        },
        'drip',
      ),
    ).toEqual([{ do: 'open', sheet: 'mark', field: 'coffee_first_drip_time' }]);
  });
});

describe('the line that counts down to a brew that saves itself', () => {
  let fixture: ComponentFixture<FormFootComponent>;
  let told: Told[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', english);
    translate.use('en');
    fixture = TestBed.createComponent(FormFootComponent);
    fixture.componentRef.setInput('bar', {
      phase: 'done',
      side: [],
      main: 'save',
    });
    told = [];
    fixture.componentInstance.told.subscribe((one) => told.push(one));
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const line = () => element().querySelector<HTMLElement>('app-note-line');
  const counts = async (seconds: number | undefined) => {
    fixture.componentRef.setInput('countdown', seconds);
    await fixture.whenStable();
  };

  it('stands before the bar only as long as something is counted', async () => {
    await counts(undefined);
    expect(line()).toBeNull();

    await counts(5);
    expect(line().textContent).toContain('Saving brew in 5\u00a0s');
    expect(line().nextElementSibling.localName).toBe('app-brew-bar');

    await counts(4);
    expect(line().textContent).toContain('Saving brew in 4\u00a0s');
    await counts(undefined);
    expect(line()).toBeNull();
  });

  it('can be ended there', async () => {
    await counts(5);

    tap(line(), 'Not yet, keep the brew open');

    expect(told).toEqual([{ do: 'notYet' }]);
  });

  it('keeps all behind the number in its place from 10 to 9', async () => {
    document.body.append(element());
    await counts(10);
    const place = () => {
      // Behind it are the shorter words for a narrow line.
      const sentence = line().querySelector('app-sentence');
      const words = [...sentence.querySelectorAll('span')].at(-1);
      return words.getBoundingClientRect().left;
    };
    const before = place();

    await counts(9);
    expect(place()).toBeCloseTo(before, 1);

    // The next one begins with a digit of its own, and leaves no gap before it.
    await counts(undefined);
    await counts(5);
    expect(place()).toBeLessThan(before - 4);
    element().remove();
  });
});
