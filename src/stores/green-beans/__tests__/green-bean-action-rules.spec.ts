import { GREEN_BEAN_ACTION } from '../../../enums/green-beans/greenBeanAction';
import {
  greenBeanBar,
  greenBeanMain,
  greenBeanMenu,
} from '../green-bean-action-rules';

const A = GREEN_BEAN_ACTION;

const roles = (groups: readonly (readonly { role: string }[])[]) =>
  groups.map((group) => group.map((entry) => entry.role));

describe('green bean action rules', () => {
  const current = { finished: false, attachments: ['photo.jpg'] };
  const archived = { finished: true, attachments: [] };

  it('roasts as the main action, also when used up, and takes an archived one back', () => {
    expect(greenBeanMain(current).role).toBe(A.TRANSFER_ROAST);
    expect(greenBeanMain(archived).role).toBe(A.UNARCHIVE);
    expect(greenBeanBar(current).map((entry) => entry.role)).toEqual([
      A.DETAIL,
      A.TRANSFER_ROAST,
    ]);
    expect(greenBeanBar(archived).map((entry) => entry.role)).toEqual([
      A.DETAIL,
      A.UNARCHIVE,
    ]);
  });

  it('groups the sheet: details and editing, roasting and the others, archiving and deleting', () => {
    expect(roles(greenBeanMenu(current, false))).toEqual([
      [A.DETAIL, A.EDIT],
      [A.TRANSFER_ROAST, A.REPEAT, A.PHOTO_GALLERY],
      [A.BEANS_CONSUMED, A.DELETE],
    ]);
  });

  it('takes an archived one back where archiving stands, without roasting or a gallery without photos', () => {
    expect(roles(greenBeanMenu(archived, false))).toEqual([
      [A.DETAIL, A.EDIT],
      [A.REPEAT],
      [A.UNARCHIVE, A.DELETE],
    ]);
  });

  it('leaves details and editing to the bar of the details', () => {
    expect(roles(greenBeanMenu(current, true))).toEqual([
      [A.TRANSFER_ROAST, A.REPEAT, A.PHOTO_GALLERY],
      [A.BEANS_CONSUMED, A.DELETE],
    ]);
    expect(greenBeanMenu(current, true).flat().at(-1)?.danger).toBeTrue();
  });
});
