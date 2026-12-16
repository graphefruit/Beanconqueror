import { planFolderExport } from './folder-export-plan';

const ZIP = 'Beanconqueror.zip';

describe('planFolderExport', () => {
  it('writes into an empty folder with the zip last and marks every file first', () => {
    expect(planFolderExport([ZIP, 'b.jpg', 'a.jpg'], [], [], ZIP)).toEqual({
      order: ['b.jpg', 'a.jpg', ZIP],
      marked: [ZIP, 'a.jpg', 'b.jpg'],
      writeMarker: true,
    });
  });

  it('stops at a file of the folder that no unfinished export wrote', () => {
    expect(
      planFolderExport([ZIP, 'a.jpg', 'b.jpg'], ['b.jpg', ZIP], [], ZIP),
    ).toEqual({ conflict: ZIP });
  });

  it('writes over the files an unfinished export marked', () => {
    const plan = planFolderExport(
      [ZIP, 'a.jpg'],
      [ZIP, 'a.jpg'],
      [ZIP, 'a.jpg'],
      ZIP,
    );

    expect(plan).toEqual({
      order: ['a.jpg', ZIP],
      marked: [ZIP, 'a.jpg'],
      writeMarker: false,
    });
  });

  it('keeps what the marker listed and adds the new files of this export', () => {
    expect(
      planFolderExport([ZIP, 'c.jpg'], ['a.jpg'], [ZIP, 'a.jpg'], ZIP),
    ).toEqual({
      order: ['c.jpg', ZIP],
      marked: [ZIP, 'a.jpg', 'c.jpg'],
      writeMarker: true,
    });
  });

  it('stops at a new file of this export the folder has, though a marker is there', () => {
    expect(planFolderExport([ZIP, 'c.jpg'], ['c.jpg'], [ZIP], ZIP)).toEqual({
      conflict: 'c.jpg',
    });
  });

  it('writes an export without the last file in its order', () => {
    expect(planFolderExport(['a.jpg'], [], [], ZIP)).toEqual({
      order: ['a.jpg'],
      marked: ['a.jpg'],
      writeMarker: true,
    });
  });
});
