import { Brew } from '../../../../classes/brew/brew';
import { IBrew } from '../../../../interfaces/brew/iBrew';
import { BrewEditComponent } from '../brew-edit.component';

describe('BrewEditComponent beans changed by an older version', () => {
  it('opens the brew with the bean and dose every reader sees', () => {
    const stored = new Brew();
    Object.assign(stored, {
      bean: 'C',
      grind_weight: 20,
      bean_parts: [
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ],
    } as Partial<IBrew>);
    const component: BrewEditComponent = Object.assign(
      Object.create(BrewEditComponent.prototype),
      {
        brew: stored,
        data: new Brew(),
        uiAnalytics: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
      },
    );

    component.ngOnInit();

    expect(component.data.bean).toBe('C');
    expect(component.data.grind_weight).toBe(20);
    expect(component.data.bean_parts).toBeUndefined();
    expect(stored.bean_parts.length).toBe(2);
  });
});
