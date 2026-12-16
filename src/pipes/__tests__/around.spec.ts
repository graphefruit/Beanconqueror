import { AroundPipe, SLOT } from '../around';

describe('AroundPipe', () => {
  const pipe = new AroundPipe();

  it('splits a text at the slot of its value', () => {
    expect(pipe.transform(`${SLOT} verbunden`)).toEqual(['', ' verbunden']);
    expect(pipe.transform(`متصل ${SLOT}.`)).toEqual(['متصل ', '.']);
  });

  it('keeps a text without slot before it', () => {
    expect(pipe.transform('Nicht eingerichtet')).toEqual([
      'Nicht eingerichtet',
      '',
    ]);
  });
});
