import { Subject } from 'rxjs';

import { MachineListening } from '../machine-listening';
import { NotedBrew } from './noted-brew';

describe('MachineListening', () => {
  let brew: NotedBrew;
  let listening: MachineListening;

  beforeEach(() => {
    brew = new NotedBrew();
    listening = MachineListening.inPlaceOf(undefined, brew);
  });

  it('knows who listens, also after the end', () => {
    expect(listening.listener).toBe(brew);
    listening.end();
    expect(listening.listener).toBe(brew);
  });

  it('has nobody to tell anything after the end', () => {
    expect(listening.current).toBe(brew);
    listening.end();
    expect(listening.current).toBeUndefined();
  });

  it('ends once, on whichever call', () => {
    const { end } = listening;
    expect(listening.ended).toBeFalse();
    end();
    end();
    expect(listening.ended).toBeTrue();
  });

  it('ends the one before', () => {
    const next = MachineListening.inPlaceOf(listening, new NotedBrew());
    expect([listening.ended, next.ended]).toEqual([true, false]);
  });

  it('takes what a stream brings until the end, and then lets go of it', () => {
    const beats = new Subject<number>();
    const taken: number[] = [];
    listening.follow(beats, (beat) => taken.push(beat));
    beats.next(1);
    beats.next(2);
    listening.end();
    beats.next(3);
    expect(taken).toEqual([1, 2]);
    expect(beats.observed).toBeFalse();
  });

  it('follows nothing that comes after the end', () => {
    const beats = new Subject<number>();
    listening.end();
    listening.follow(beats, fail);
    expect(beats.observed).toBeFalse();
  });

  it('gives back once what was lent for it, also when that comes after the end', () => {
    const given: string[] = [];
    listening.onEnd(() => given.push('lent before'));
    expect(given).toEqual([]);
    listening.end();
    listening.end();
    listening.onEnd(() => given.push('lent after'));
    expect(given).toEqual(['lent before', 'lent after']);
  });

  it('takes an answer, but none that comes after the end', () => {
    const answers: string[] = [];
    const take = listening.untilEnd((answer: string) => answers.push(answer));
    take('in time');
    listening.end();
    take('late');
    expect(answers).toEqual(['in time']);
  });
});
