import {
  FolderFileItem,
  FolderFileResult,
} from '../../../native/folder-import';
import { backupAttachments } from '../../../services/attachmentManifest/backup-attachment-rules';
import {
  announcementDue,
  folderImportItems,
  progressDue,
  stageFolderFiles,
  zipItem,
} from '../folder-import-rules';

const photo = (_target: string): FolderFileItem => ({
  candidates: [_target],
  target: _target,
  compare: 'size',
});

describe('folderImportItems', () => {
  it('compares a photo by its size and a graph by its bytes', () => {
    const attachments = backupAttachments('BREWS', {
      config: { uuid: 'brew-1' },
      attachments: ['photo_brew.jpg'],
      flow_profile: 'brews/brew-1_flow_profile.json',
    });

    expect(folderImportItems(attachments)).toEqual([
      photo('photo_brew.jpg'),
      {
        candidates: ['brews/brew-1_flow_profile.json'],
        target: 'brews/brew-1_flow_profile.json',
        compare: 'content',
      },
    ]);
  });

  it('compares a graph under another name by its bytes too, and keeps the place an older export wrote it to', () => {
    const [item] = folderImportItems(
      backupAttachments('GRAPH', {
        config: { uuid: 'graph-1' },
        flow_profile: 'graphs/another-name.json',
      }),
    );

    expect(item).toEqual({
      candidates: [
        'graphs/another-name.json',
        'graphs/graph-1_flow_profile.json',
      ],
      target: 'graphs/another-name.json',
      compare: 'content',
    });
  });

  it('names a file two entries share once', () => {
    const attachments = [
      ...backupAttachments('BEANS', { attachments: ['photo_bean.jpg'] }),
      ...backupAttachments('BEANS', { attachments: ['/photo_bean.jpg'] }),
    ];

    expect(folderImportItems(attachments)).toEqual([photo('photo_bean.jpg')]);
  });

  it('leaves out a file:// photo of early iOS versions, which no folder holds', () => {
    const attachments = backupAttachments('BEANS', {
      attachments: ['file:///var/mobile/Documents/photo_bean.jpg'],
    });

    expect(folderImportItems(attachments)).toEqual([]);
  });
});

describe('zipItem', () => {
  it('always copies the zip', () => {
    expect(zipItem('Beanconqueror.zip')).toEqual({
      candidates: ['Beanconqueror.zip'],
      target: 'Beanconqueror.zip',
      compare: 'never',
    });
  });
});

describe('stageFolderFiles', () => {
  const items = Array.from({ length: 120 }, (_, i) => photo(`photo_${i}.jpg`));

  /** Answers for each item what `_result` tells, and records the portions. */
  function copierWith(_result: (_target: string) => FolderFileResult) {
    return jasmine
      .createSpy('copier')
      .and.callFake((_items: readonly FolderFileItem[]) =>
        Promise.resolve(_items.map(({ target }) => _result(target))),
      );
  }

  it('hands the files over in portions of 50 and tells the progress after each', async () => {
    const copier = copierWith((_target) =>
      _target.endsWith('0.jpg') ? 'unchanged' : 'copied',
    );
    const progress: [number, number][] = [];

    const staged = await stageFolderFiles(items, copier, (_done, _skipped) =>
      progress.push([_done, _skipped]),
    );

    const portions = copier.calls.allArgs() as [FolderFileItem[]][];
    expect(portions.map(([_portion]) => _portion.length)).toEqual([50, 50, 20]);
    expect(progress).toEqual([
      [0, 0],
      [50, 5],
      [100, 10],
      [120, 12],
    ]);
    expect(staged).toEqual({
      unchanged: new Set(
        items.map(({ target }) => target).filter((_t) => _t.endsWith('0.jpg')),
      ),
      staged: new Set(
        items.map(({ target }) => target).filter((_t) => !_t.endsWith('0.jpg')),
      ),
    });
  });

  it('counts a file in none of its places neither as staged nor as unchanged', async () => {
    const staged = await stageFolderFiles(
      [photo('a.jpg')],
      copierWith(() => 'absent'),
      () => undefined,
    );

    expect(staged).toEqual({ unchanged: new Set(), staged: new Set() });
  });

  it('stops at the first file that cannot be read and names it', async () => {
    const copier = copierWith((_target) =>
      _target === 'photo_60.jpg' ? 'failed' : 'copied',
    );

    expect(await stageFolderFiles(items, copier, () => undefined)).toEqual({
      failed: 'photo_60.jpg',
    });
    expect(copier).toHaveBeenCalledTimes(2);
  });

  it('takes a missing answer of the copier as a failure', async () => {
    const copier = jasmine.createSpy('copier').and.resolveTo([]);

    expect(
      await stageFolderFiles([photo('a.jpg')], copier, () => undefined),
    ).toEqual({ failed: 'a.jpg' });
  });

  it('tells the progress of nothing to copy at once', async () => {
    const copier = copierWith(() => 'copied');
    const onProgress = jasmine.createSpy('onProgress');

    await stageFolderFiles([], copier, onProgress);

    expect(copier).not.toHaveBeenCalled();
    expect(onProgress).toHaveBeenCalledOnceWith(0, 0);
  });
});

describe('progressDue', () => {
  it('shows the first progress', () => {
    expect(progressDue(1000, undefined, 1, 100)).toBeTrue();
  });

  it('shows the progress at most every 250 ms', () => {
    expect(progressDue(1249, 1000, 2, 100)).toBeFalse();
    expect(progressDue(1250, 1000, 3, 100)).toBeTrue();
  });

  it('always shows that it is done', () => {
    expect(progressDue(1001, 1000, 100, 100)).toBeTrue();
  });
});

describe('announcementDue', () => {
  const at = (_done: number, _phase: 'load' | 'save' | 'apply' = 'load') => ({
    phase: _phase,
    done: _done,
    total: 1455,
    skipped: 0,
  });

  it('tells when a phase starts', () => {
    expect(announcementDue(undefined, at(0))).toBeTrue();
    expect(announcementDue(at(1455), at(0, 'apply'))).toBeTrue();
  });

  it('tells each tenth of a phase only', () => {
    expect(announcementDue(at(0), at(145))).toBeFalse();
    expect(announcementDue(at(0), at(146))).toBeTrue();
    expect(announcementDue(at(146), at(290))).toBeFalse();
    expect(announcementDue(at(146), at(291))).toBeTrue();
  });

  it('always tells that a phase is done, also an empty one', () => {
    expect(announcementDue(at(1400), at(1455))).toBeTrue();
    expect(
      announcementDue(
        { phase: 'save', done: 0, total: 0, skipped: 0 },
        { phase: 'save', done: 0, total: 0, skipped: 0 },
      ),
    ).toBeTrue();
  });
});
