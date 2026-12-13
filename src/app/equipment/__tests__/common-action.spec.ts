import { DeleteChoice } from '../../../stores/delete-flow';
import { CommonActionRunner, runCommonAction } from '../common-action';

describe('runCommonAction', () => {
  const ref = { uuid: 'u1', name: 'Niche' };
  let archive: jasmine.Spy<CommonActionRunner['archive']>;
  let unarchive: jasmine.Spy<CommonActionRunner['unarchive']>;
  let remove: jasmine.Spy<CommonActionRunner['delete']>;
  let gone: jasmine.Spy<() => void>;
  let showBrews: jasmine.Spy<() => Promise<void>>;
  let askDelete: jasmine.Spy<(brews: number) => Promise<DeleteChoice>>;

  beforeEach(() => {
    archive = jasmine.createSpy('archive');
    unarchive = jasmine.createSpy('unarchive');
    remove = jasmine.createSpy('delete');
    gone = jasmine.createSpy('gone');
    showBrews = jasmine.createSpy('showBrews').and.resolveTo();
    askDelete = jasmine.createSpy('askDelete');
  });

  const run = (role: string | undefined) =>
    runCommonAction({ archive, unarchive, delete: remove }, ref, role, {
      showBrews,
      askDelete,
      gone,
    });

  it('shows the brews', async () => {
    expect(await run('SHOW_BREWS')).toBeTrue();
    expect(showBrews).toHaveBeenCalledTimes(1);
    expect(gone).not.toHaveBeenCalled();
  });

  it('calls gone after archiving or restoring was stored', async () => {
    archive.and.resolveTo(true);
    unarchive.and.resolveTo(true);

    expect(await run('ARCHIVE')).toBeTrue();
    expect(archive).toHaveBeenCalledWith(ref);
    expect(await run('UNARCHIVE')).toBeTrue();
    expect(unarchive).toHaveBeenCalledWith(ref);
    expect(gone).toHaveBeenCalledTimes(2);
  });

  it('keeps the entry when archiving or restoring failed', async () => {
    archive.and.resolveTo(false);
    unarchive.and.resolveTo(false);

    expect(await run('ARCHIVE')).toBeTrue();
    expect(await run('UNARCHIVE')).toBeTrue();
    expect(gone).not.toHaveBeenCalled();
  });

  it('passes the sheet and gone to deleting', async () => {
    remove.and.resolveTo('deleted');

    expect(await run('DELETE')).toBeTrue();
    expect(remove).toHaveBeenCalledWith(ref, askDelete, gone);
    expect(gone).not.toHaveBeenCalled();
  });

  it('calls gone exactly once when the entry was archived instead', async () => {
    remove.and.resolveTo('archived');

    await run('DELETE');

    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('leaves other roles to the menu', async () => {
    expect(await run('MERGE')).toBeFalse();
    expect(await run(undefined)).toBeFalse();
    expect(archive).not.toHaveBeenCalled();
    expect(unarchive).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(showBrews).not.toHaveBeenCalled();
  });
});
