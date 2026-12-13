import { signal } from '@angular/core';

import { selectionState, selectResult } from '../selection-state';

const entry = (uuid: string, name: string) => ({ config: { uuid }, name });

describe('selectionState', () => {
  it('ticks the values it opened with and follows ticks after', () => {
    const state = selectionState(() => ['b']);

    expect(state.multipleSelection()).toEqual({ b: true });
    state.tick('a', true);
    state.tick('b', false);
    expect(state.multipleSelection()).toEqual({ b: false, a: true });
  });

  it('gives the ticked entries in the order given, not of the taps', () => {
    const state = selectionState(() => []);
    state.tick('c', true);
    state.tick('a', true);
    state.tick('b', true);
    state.tick('b', false);

    expect(
      state
        .ticked([entry('a', 'A'), entry('b', 'B'), entry('c', 'C')])
        .map((chosen) => chosen.config.uuid),
    ).toEqual(['a', 'c']);
  });

  it('starts one choice on the first value, or on the row given', () => {
    expect(selectionState(() => ['b', 'c']).radioSelection()).toBe('b');
    expect(selectionState(() => []).radioSelection()).toBeUndefined();
    expect(
      selectionState(
        () => ['df64'],
        () => 'df64|ssp',
      ).radioSelection(),
    ).toBe('df64|ssp');
  });

  it('starts again when the values it opened with change', () => {
    const values = signal<readonly string[]>(['a']);
    const state = selectionState(values);
    state.radioSelection.set('b');
    state.tick('b', true);

    values.set(['c']);

    expect(state.radioSelection()).toBe('c');
    expect(state.multipleSelection()).toEqual({ c: true });
  });
});

describe('selectResult', () => {
  it('hands back the uuids and the names joined by a comma', () => {
    expect(selectResult([entry('a', 'Tap'), entry('b', 'Öko')])).toEqual({
      selected_values: ['a', 'b'],
      selected_text: 'Tap, Öko',
    });
    expect(selectResult([])).toEqual({
      selected_values: [],
      selected_text: '',
    });
  });
});
