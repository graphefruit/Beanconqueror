import { OpenedForm } from '../../__tests__/opened-form';
import { runFramesAtOnce } from '../../../../../test-utils/frames-at-once';
import { BrewNewPage } from '../../brew-new.page';

describe('the plate in a form on a wide screen', () => {
  let form: OpenedForm<BrewNewPage>;
  let appRule: HTMLStyleElement;

  beforeEach(() => {
    // The rule of every page from 768 on in app.scss, which is not loaded in tests.
    appRule = document.createElement('style');
    appRule.textContent =
      'ion-content { --padding-start: 2.5%; --padding-end: 2.5%; }';
    document.head.append(appRule);
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage);
  });
  afterEach(() => {
    form.close();
    appRule.remove();
  });

  it('is one dark surface with the title row, from edge to edge', async () => {
    const edgesOf = (part: string) => {
      const { left, right } = form.find(part).getBoundingClientRect();
      return [left, right];
    };
    for (const [width, height] of [
      [844, 390],
      [1024, 768],
    ]) {
      form.resize(width, height);
      await form.filled();
      expect(edgesOf('ion-header')).toEqual([0, width]);
      expect(edgesOf('app-brew-plate .ground')).toEqual([0, width]);
    }
  });
});
