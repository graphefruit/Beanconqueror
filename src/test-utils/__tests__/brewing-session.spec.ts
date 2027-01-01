import { BrewFlow } from '../../classes/brew/brewFlow';
import { BrewingSession } from '../brewing-session';
import { useFakeClock } from '../fake-clock';

describe('BrewingSession', () => {
  let session: BrewingSession;

  useFakeClock();
  beforeEach(() => (session = new BrewingSession()));
  afterEach(() => session.dispose());

  const phase = () => session.state().phase;

  it('begins, ends and goes on with its keys, and throws the brew away', () => {
    const phases = (
      ['start', 'finish', 'resume', 'finish', 'reset'] as const
    ).map((key) => {
      session.press(key);
      return phase();
    });

    expect(phases).toEqual(['running', 'done', 'running', 'done', 'before']);
    expect(session.pressed.length).toBe(5);
  });

  it('only notes a key that asks for a device', () => {
    session.press('tare');

    expect(session.pressed).toEqual(['tare']);
    expect(phase()).toBe('before');
  });

  it('has the curve of its scale at once, and in each brew to come', () => {
    const flow = new BrewFlow();

    session.records(flow);
    expect(session.shotSoFar()?.flow).toBe(flow);

    session.press('reset');
    session.press('start');
    const began = Date.now();
    session.press('finish');

    expect(session.shotSoFar()?.flow).toBe(flow);
    expect(session.shotSoFar()?.beganAt).toBe(began);
  });
});
