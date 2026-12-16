import { backupAttachments } from './backup-attachment-rules';

describe('backupAttachments', () => {
  it('looks for a photo under the path its entry names', () => {
    expect(
      backupAttachments('BEANS', {
        config: { uuid: 'bean-1' },
        attachments: ['photo_a.jpg', '/photo_b.jpg'],
      }),
    ).toEqual([
      {
        path: 'photo_a.jpg',
        target: 'photo_a.jpg',
        candidates: ['photo_a.jpg'],
      },
      {
        path: '/photo_b.jpg',
        target: 'photo_b.jpg',
        candidates: ['photo_b.jpg'],
      },
    ]);
  });

  it('looks for a photo named Cloud/… also without that part, as the iOS app folder holds it', () => {
    expect(
      backupAttachments('BEANS', {
        config: { uuid: 'bean-1' },
        attachments: ['Cloud/beanconqueror_image8.jpg'],
      }),
    ).toEqual([
      {
        path: 'Cloud/beanconqueror_image8.jpg',
        target: 'Cloud/beanconqueror_image8.jpg',
        candidates: [
          'Cloud/beanconqueror_image8.jpg',
          'beanconqueror_image8.jpg',
        ],
      },
    ]);
  });

  it('looks for a flow profile also under the uuid of its entry, where older exports wrote it', () => {
    const flow = (_collection: string, _path: string) =>
      backupAttachments(_collection, {
        config: { uuid: 'u' },
        flow_profile: _path,
      }).map((_file) => _file.candidates);

    expect(flow('BREWS', 'brews/other.json')).toEqual([
      ['brews/other.json', 'brews/u_flow_profile.json'],
    ]);
    expect(flow('GRAPH', 'graphs/other.json')).toEqual([
      ['graphs/other.json', 'graphs/u_flow_profile.json'],
    ]);
    expect(flow('BARISTAMODE_BREWS', 'baristamode/other.json')).toEqual([
      ['baristamode/other.json', 'baristamode/u_flow_profile.json'],
    ]);
    // Named as older exports did: tried once.
    expect(flow('BREWS', 'brews/u_flow_profile.json')).toEqual([
      ['brews/u_flow_profile.json'],
    ]);
  });

  it('copies a flow profile to the path its entry names, which the app reads', () => {
    expect(
      backupAttachments('GRAPH', {
        config: { uuid: 'u' },
        flow_profile: '/graphs/other.json',
      })[0].target,
    ).toBe('graphs/other.json');
  });

  it('takes the imported reference graph of a brew under its uuid', () => {
    expect(
      backupAttachments('BREWS', {
        config: { uuid: 'u' },
        flow_profile: '',
        reference_flow_profile: { type: 'IMPORTED_GRAPH' },
      }),
    ).toEqual([
      {
        path: 'importedGraph/u_flow_profile.json',
        target: 'importedGraph/u_flow_profile.json',
        candidates: ['importedGraph/u_flow_profile.json'],
      },
    ]);
  });

  it('has no place in a backup for a file:// URI of early iOS versions', () => {
    const uri = 'file:///var/mobile/Documents/photo.jpg';

    expect(
      backupAttachments('BEANS', { config: { uuid: 'b' }, attachments: [uri] }),
    ).toEqual([{ path: uri, target: uri, candidates: [] }]);
  });

  it('has no uuid to try for an entry without one', () => {
    expect(
      backupAttachments('BREWS', { flow_profile: 'brews/x.json' })[0]
        .candidates,
    ).toEqual(['brews/x.json']);
    expect(backupAttachments('BEANS', null)).toEqual([]);
  });
});
