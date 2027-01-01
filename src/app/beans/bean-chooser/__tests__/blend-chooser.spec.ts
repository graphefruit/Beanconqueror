import { computed, signal } from '@angular/core';

import { accessibleName } from '../../../../test-utils/accessible-name';
import { ADD_PRESS } from '../bean-chooser-keys';
import type { Blend } from '../blend';
import { FROZEN, OpenedBeanChooser, storedBean } from './opened-bean-chooser';

describe('the beans of a brew in their chooser', () => {
  let chooser: OpenedBeanChooser;
  const inBrew = signal<readonly string[]>([]);
  const BLEND: Blend = {
    inBrew,
    beans: computed(() =>
      inBrew().map((name) => ({ name, roast: 3, facts: ['Dosis 12 g'] })),
    ),
    add: (uuid) => inBrew.update((beans) => [...beans, uuid]),
    remove: (at) =>
      inBrew.update((beans) => beans.filter((_, index) => index !== at)),
  };
  const KEYS = [
    { press: ADD_PRESS, text: 'Neue Bohne' },
    { press: 'done', text: 'Fertig', isMain: true },
  ];

  beforeEach(async () => {
    inBrew.set(['Daterra']);
    chooser = new OpenedBeanChooser(
      storedBean('Daterra'),
      storedBean('Kiambu'),
      storedBean('Sidamo'),
      storedBean('Portion', FROZEN),
    );
    await chooser.open({ blend: BLEND, keys: KEYS });
  });
  afterEach(() => chooser.close());

  const all = (selector: string) => [
    ...chooser.element.querySelectorAll<HTMLElement>(selector),
  ];
  const title = () => all('h1')[0].innerText.trim();

  it('stand above those that a tap adds, and the sheet stays', async () => {
    expect(title()).toBe('Weitere Bohne dazu');
    expect(all('app-blend-beans li').length).toBe(1);
    expect(all('app-blend-beans button')).toEqual([]);
    const kiambu = chooser.row('Kiambu');
    expect([kiambu.role, kiambu.ariaChecked, kiambu.tabIndex]).toEqual([
      'button',
      null,
      0,
    ]);
    expect(accessibleName(kiambu)).toMatch(/^Kiambu .* dazunehmen$/);

    await chooser.tap(kiambu);

    expect(inBrew()).toEqual(['Daterra', 'Kiambu']);
    expect(chooser.names()).toEqual(['Sidamo']);
    expect(title()).toBe('Bohnen');
    expect(chooser.answers).toEqual([]);
    expect(document.activeElement).toBe(all('app-blend-beans h2')[0]);
  });

  it('can be taken out of several, or be swapped for another one', async () => {
    await chooser.tap(chooser.row('Kiambu'));
    await chooser.tap(chooser.button('Kiambu tauschen'));
    expect(chooser.answers).toEqual([{ uuids: [], pressed: 'swap-1' }]);

    await chooser.tap(chooser.button('Diese Bohne entfernen (Daterra)'));
    expect(inBrew()).toEqual(['Kiambu']);
    expect(chooser.names()).toContain('Daterra');
    expect(all('app-blend-beans button')).toEqual([]);
  });

  it('have one more that is new with the key at the foot', async () => {
    chooser.addBean = () =>
      chooser.stored.update((beans) => [...beans, storedBean('New')]);
    await chooser.tap(chooser.button('Neue Bohne'));
    expect(inBrew()).toEqual(['Daterra', 'New']);

    chooser.addBean = () => undefined;
    await chooser.tap(chooser.button('Neue Bohne'));
    expect(document.activeElement).toBe(chooser.button('Neue Bohne'));

    await chooser.tap(chooser.button('Fertig'));
    expect(chooser.answers).toEqual([{ uuids: [], pressed: 'done' }]);
  });
});
