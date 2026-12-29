import { CoveredText } from '../covered-text';

describe('CoveredText', () => {
  let text: CoveredText;
  let weight: HTMLElement;
  let pressure: HTMLElement;

  beforeEach(() => {
    text = new CoveredText();
    weight = document.createElement('span');
    pressure = document.createElement('span');
  });

  it('writes the text at once while nothing covers it', () => {
    text.write(weight, '12.5 g');

    expect(weight.textContent).toBe('12.5 g');
  });

  it('leaves a text alone that stands there already, as it would be painted again', () => {
    const write = spyOnProperty(weight, 'textContent', 'set').and.callThrough();
    text.write(weight, '12.5 g');
    text.write(weight, '12.5 g');
    text.setCovered(true);
    text.write(weight, '12.5 g');
    text.setCovered(false);
    expect(write).toHaveBeenCalledOnceWith('12.5 g');

    text.write(weight, '12.6 g');
    expect(weight.textContent).toBe('12.6 g');
  });

  it('leaves covered elements alone and writes the last text of each when uncovered', () => {
    text.write(weight, '1 g');
    text.setCovered(true);
    const nodes = weight.childNodes[0];

    text.write(weight, '2 g');
    text.write(pressure, '8 bar');
    text.write(weight, '3 g');
    // Not even the same text again: every write makes the page paint it anew.
    expect(weight.childNodes[0]).toBe(nodes);
    expect(weight.textContent).toBe('1 g');
    expect(pressure.textContent).toBe('');

    text.setCovered(false);
    expect(weight.textContent).toBe('3 g');
    expect(pressure.textContent).toBe('8 bar');

    text.write(weight, '4 g');
    expect(weight.textContent).toBe('4 g');
  });

  it('writes nothing twice once uncovered', () => {
    text.setCovered(true);
    text.write(weight, '2 g');
    text.setCovered(false);
    weight.textContent = 'later';

    text.setCovered(true);
    text.setCovered(false);

    expect(weight.textContent).toBe('later');
  });

  it('skips an element that is not there', () => {
    expect(() => text.write(undefined, '2 g')).not.toThrow();
    text.setCovered(true);
    expect(() => text.write(undefined, '2 g')).not.toThrow();
    expect(() => text.setCovered(false)).not.toThrow();
  });
});
