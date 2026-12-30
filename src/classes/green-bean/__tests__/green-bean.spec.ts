import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { GreenBean } from '../green-bean';

describe('GreenBean', () => {
  it('reads "Archived" and "Decaffeinated" kept as text by the Excel import as yes or no', () => {
    const stored = { finished: 'no', decaffeinated: 'ja' };
    const bean = new GreenBean();
    bean.initializeByObject(stored as unknown as IGreenBean);

    expect(bean.finished).toBeFalse();
    expect(bean.decaffeinated).toBeTrue();
    expect(stored.finished).toBe('no');
  });
});
