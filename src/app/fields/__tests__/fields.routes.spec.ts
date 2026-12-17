import { Type } from '@angular/core';
import { Route } from '@angular/router';

import { routes as homeRoutes } from '../../home/home.routes';
import { BEAN_CARD_VIEWS_LINK, CARD_VIEWS_LINK } from '../card-views-link';
import { CardViewsPage } from '../card-views.page';
import { routes as cardViewRoutes } from '../card-views.routes';
import { FieldsBeanCardPage } from '../fields-bean-card.page';
import { FieldsBeansPage } from '../fields-beans.page';
import { FieldsTemplatePage } from '../fields-template.page';
import { FieldsPage } from '../fields.page';
import { routes } from '../fields.routes';

describe('the routes of the fields', () => {
  /** The page a route loads; a module gives its default export, as Angular takes it. */
  async function page(route: Route | undefined): Promise<Type<unknown>> {
    const loaded = (await route?.loadComponent?.()) as {
      default: Type<unknown>;
    };
    return loaded.default;
  }
  const at = (path: string) => routes.find((route) => route.path === path);

  it('lead to the overview, the template and the two pages of a bean', async () => {
    expect(await page(at(''))).toBe(FieldsPage);
    expect(await page(at('template'))).toBe(FieldsTemplatePage);
    expect(await page(at('beans/form'))).toBe(FieldsBeansPage);
    expect(await page(at('beans/card'))).toBe(FieldsBeanCardPage);
  });

  it('open in the stack of the profile', async () => {
    const route = homeRoutes.find((one) => one.path === 'profile/fields');
    expect(await route?.loadChildren?.()).toEqual(
      jasmine.objectContaining({ default: routes }),
    );
  });

  it('take the former parameter pages to Profile › Fields', () => {
    for (const path of [
      'profile/brew-parameter',
      'profile/brew-parameter/:page',
      'profile/bean-parameter',
      'brews/brew-parameter/:page',
      'beans/bean-parameter',
      // The former gears of the brew and bean lists.
      'brews/fields',
      'beans/fields/:page',
    ]) {
      expect(homeRoutes.find((one) => one.path === path))
        .withContext(path)
        .toEqual(
          jasmine.objectContaining({
            redirectTo: '/home/profile/fields',
            pathMatch: 'full',
          }),
        );
    }
  });

  it('lead from the brews to the views and the template at its card', async () => {
    const route = homeRoutes.find(
      (one) => `/home/${one.path}` === CARD_VIEWS_LINK,
    );
    expect(await route?.loadChildren?.()).toEqual(
      jasmine.objectContaining({ default: cardViewRoutes }),
    );
    const at = (path: string) =>
      cardViewRoutes.find((one) => one.path === path);
    expect(await page(at(''))).toBe(CardViewsPage);
    expect(await page(at('template'))).toBe(FieldsTemplatePage);
    expect(at('template')?.data).toEqual({ tab: 'card' });
  });

  it('lead from the beans to the views of the bean card, back to the beans', async () => {
    const route = homeRoutes.find(
      (one) => `/home/${one.path}` === BEAN_CARD_VIEWS_LINK,
    );
    expect(await page(route)).toBe(FieldsBeanCardPage);
    expect(route?.data).toEqual({ back: '/home/beans' });
  });
});
