import { Type } from '@angular/core';
import { Route } from '@angular/router';

import { routes as homeRoutes } from '../../home/home.routes';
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
    expect(at('beans/form')?.data).toEqual({
      setting: 'bean_manage_parameters',
    });
    expect(await page(at('beans/card'))).toBe(FieldsBeansPage);
    expect(at('beans/card')?.data).toEqual({
      setting: 'bean_visible_list_view_parameters',
    });
  });

  it('open in the stack of the profile, the brews and the beans', async () => {
    for (const path of ['profile/fields', 'brews/fields', 'beans/fields']) {
      const route = homeRoutes.find((one) => one.path === path);
      expect(await route?.loadChildren?.())
        .withContext(path)
        .toEqual(jasmine.objectContaining({ default: routes }));
    }
  });

  it('take the former parameter pages to Profile › Fields', () => {
    for (const path of [
      'profile/brew-parameter',
      'profile/brew-parameter/:page',
      'profile/bean-parameter',
      'brews/brew-parameter/:page',
      'beans/bean-parameter',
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
});
