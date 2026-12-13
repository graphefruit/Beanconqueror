import { Subscription } from 'rxjs';

import { Logger } from '../logger';

// The Bluetooth log switch in the settings turns Logger on and off for all scales.
describe('Logger', () => {
  let entries: { type: string; log: string }[];
  let subscription: Subscription;

  beforeEach(() => {
    entries = [];
    subscription = Logger.attachOnLog().subscribe((entry) =>
      entries.push(entry),
    );
  });

  afterEach(() => {
    subscription.unsubscribe();
    Logger.enableLog();
  });

  it('writes logDirect as a debug entry while the log is on', () => {
    Logger.enableLog();

    new Logger('X').logDirect('a');

    expect(entries).toEqual([{ type: 'DEBUG', log: 'X: ["a"]' }]);
  });

  it('keeps logDirect silent while the log is off', () => {
    Logger.disableLog();

    new Logger('X').logDirect('a');

    expect(entries).toEqual([]);
  });

  it('tags each level and stays silent for all of them while the log is off', () => {
    const logger = new Logger('Scale');

    logger.log('l');
    logger.info('i');
    logger.error('e', 1);
    logger.debug('d');
    Logger.disableLog();
    logger.log('l');
    logger.info('i');
    logger.error('e');
    logger.debug('d');

    expect(entries).toEqual([
      { type: 'LOG', log: 'Scale: ["l"]' },
      { type: 'INFO', log: 'Scale: ["i"]' },
      { type: 'ERROR', log: 'Scale: ["e",1]' },
      { type: 'DEBUG', log: 'Scale: ["d"]' },
    ]);
  });

  it('uses DEFAULT as prefix without a name', () => {
    new Logger().info('x');

    expect(entries).toEqual([{ type: 'INFO', log: 'DEFAULT: ["x"]' }]);
  });
});
