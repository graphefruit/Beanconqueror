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
  it('holds the pages opened beside the hub and goes back one at a time', () => {
    TestBed.configureTestingModule({ providers: [ProfilePane] });
    const pane = TestBed.inject(ProfilePane);
    expect(pane.target()).toBeUndefined();

    pane.open('waage', 'scale.tareOnOpen');
    expect(pane.target()).toEqual({ page: 'waage', focus: 'scale.tareOnOpen' });
    pane.open('live-graph');
    expect(pane.target()).toEqual({ page: 'live-graph', focus: undefined });

    expect(pane.back()).toBe('live-graph');
    expect(pane.target()?.page).toBe('waage');
    expect(pane.back()).toBe('waage');
    expect(pane.target()).toBeUndefined();
    expect(pane.back()).toBeUndefined();

    pane.open('waage');
    pane.open('logs');
    pane.close();
    expect(pane.target()).toBeUndefined();
  });
});
