import { formFoot } from '../form-foot';

describe('what sheets and messages of the form leave free', () => {
  const page = document.createElement('main');
  const foot = () => page.querySelector<HTMLElement>('app-form-foot');

  it('is its bar at the lower edge of the screen', () => {
    page.innerHTML = '<ion-content></ion-content><app-form-foot />';

    expect(formFoot(page)).toBe(foot());
  });

  it('is nothing where the bar ends the paper, or is away', () => {
    page.innerHTML = '<ion-content><app-form-foot /></ion-content>';
    expect(foot()).not.toBeNull();
    expect(formFoot(page)).toBeUndefined();

    page.innerHTML = '<ion-content></ion-content>';
    expect(formFoot(page)).toBeUndefined();
  });
});
