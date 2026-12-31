import { TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import type {
  BrewBarAction,
  BrewBarButtons,
} from '../../../../interfaces/brew/brew-bar';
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
