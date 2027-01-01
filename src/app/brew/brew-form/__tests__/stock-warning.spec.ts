import { TestBed } from '@angular/core/testing';

import { Announcer } from '../../../../services/a11y/announcer.service';
import {
  bean,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { tap } from '../../../../test-utils/tap';
import { BrewFormActions } from '../brew-form-actions';
import { BrewFormView } from '../brew-form-view';
import { BrewNewPage } from '../brew-new.page';
import { OpenedForm } from './opened-form';

describe('a bag that has less than the brew takes', () => {
  let form: OpenedForm<BrewNewPage>;
  let said: string[];

  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(
      BrewNewPage,
      { bean_preset: { config: { uuid: 'kenya' } } },
      kitchen({ beans: [{ ...bean('kenya'), weight: 14 }] }),
    );
    said = [];
    spyOn(TestBed.inject(Announcer), 'announce').and.callFake(
      (text) => said.push(text) > 0,
    );
    await form.filled();
  });
  afterEach(() => form.close());

  const weigh = async (text: string) => {
    form.get(BrewFormActions).run({ do: 'enter', field: 'grind_weight', text });
    form
      .get(BrewFormActions)
      .run({ do: 'enter', field: 'bean_weight_in', text: '' });
    await form.drawn();
  };
  const about = () => said.filter((text) => text.includes('14'));

  it('is said once, stands in the row of the bean, and holds nothing up', async () => {
    await weigh('10');
    said.length = 0;
    await weigh('14,1');

    expect(about().length).toBe(1);
    expect(about()[0]).toContain('kenya');
    const [{ notes }] = form
      .get(BrewFormView)
      .choices()
      .beans.map(({ choice }) => choice);
    expect(notes.map(({ tone }) => tone)).toEqual(['warn']);

    await weigh('14,2');
    expect(about().length).toBe(1);

    tap(form.find('app-brew-bar'), 'Start timer');
    expect(form.session.pressed).toEqual(['start']);
  });
});
