import { typeKeys } from '../../../../components/ui/select-on-focus/__tests__/tap-field';
import {
  brewAt,
  kitchen,
  settings,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { BrewNewPage } from '../brew-new.page';
import { OpenedForm } from './opened-form';

const BREWED = ['Lungo', 'Cappuccino', 'Lungo', 'Flat White'];

describe('the type of a coffee in the form of its brew', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(
      BrewNewPage,
      {},
      kitchen({
        settings: settings(false),
        brews: BREWED.map((coffee_type, at) =>
          brewAt(at + 1, {
            bean: 'kenya',
            method_of_preparation: 'v60',
            coffee_type,
          }),
        ),
      }),
    );
    await form.filled();
    await form.brews({ water: 250 });
  });
  afterEach(() => form.close());

  const field = () =>
    form
      .all<HTMLLabelElement>('label')
      .find(({ textContent }) => textContent.trim() === 'Coffee Type')
      ?.control as HTMLInputElement;
  const offered = () =>
    form.all('[role="option"]').map(({ textContent }) => textContent.trim());

  it('is offered from earlier brews, that of the newest one first', async () => {
    expect(offered()).toEqual([]);

    field().focus();
    await form.drawn();

    expect(offered()).toEqual(['Flat White', 'Lungo', 'Cappuccino']);
  });

  it('is only offered with what is typed in it, and is that of the brew once it is chosen', async () => {
    field().focus();
    typeKeys('c');
    await form.drawn();
    expect(offered()).toEqual(['Cappuccino']);

    form.find('[role="option"]').click();
    await form.drawn();
    field().blur();
    await form.drawn();

    expect(form.brew.entry().draft.values.coffee_type).toBe('Cappuccino');
    expect(field().value).toBe('Cappuccino');
  });
});
