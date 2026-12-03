import { TestBed } from '@angular/core/testing';

import { LOGS_PATH } from '../../../stores/settings/settings-registry';
import { DEVICES_PATH } from '../devices/devices';
import { panePageOf, ProfilePane } from '../profile-pane';

describe('panePageOf', () => {
  it('names the logs and every page below the devices group', () => {
    expect(panePageOf(LOGS_PATH)).toBe('logs');
    expect(panePageOf(`${DEVICES_PATH}/waage`)).toBe('waage');
    expect(panePageOf(`${DEVICES_PATH}/live-graph`)).toBe('live-graph');
    expect(panePageOf(`${DEVICES_PATH}/bekannte-geraete`)).toBe(
      'bekannte-geraete',
    );
  });

  it('names nothing for the group itself or a path that leaves the hub', () => {
    expect(panePageOf(DEVICES_PATH)).toBeUndefined();
    expect(panePageOf(`${DEVICES_PATH}/unknown`)).toBeUndefined();
    expect(panePageOf('/home/profile/settings/bruehen')).toBeUndefined();
    expect(panePageOf('/home/profile/info/about')).toBeUndefined();
  });
});

describe('ProfilePane', () => {
  it('holds the page opened beside the hub until it is closed', () => {
    TestBed.configureTestingModule({ providers: [ProfilePane] });
    const pane = TestBed.inject(ProfilePane);
    expect(pane.target()).toBeUndefined();

    pane.open('waage', 'scale.tareOnOpen');
    expect(pane.target()).toEqual({ page: 'waage', focus: 'scale.tareOnOpen' });

    pane.close();
    expect(pane.target()).toBeUndefined();
  });
});
