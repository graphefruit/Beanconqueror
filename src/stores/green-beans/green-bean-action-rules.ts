import { GREEN_BEAN_ACTION } from '../../enums/green-beans/greenBeanAction';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';

/** An action of a green bean card, its detail or its sheet "More actions". */
export interface GreenBeanActionEntry {
  readonly role: GREEN_BEAN_ACTION;
  readonly translationKey: string;
  readonly icon: string;
  /** Drawn as a destructive action. */
  readonly danger?: true;
}

type MenuGreenBean = Pick<DeepReadonly<IGreenBean>, 'finished' | 'attachments'>;

const A = GREEN_BEAN_ACTION;

function entry(
  role: GREEN_BEAN_ACTION,
  translationKey: string,
  icon: string,
): GreenBeanActionEntry {
  return { role, translationKey, icon };
}

const DETAIL = entry(A.DETAIL, 'DETAIL', 'list-outline');
const ROAST = entry(
  A.TRANSFER_ROAST,
  'TRANSFER_ROAST',
  'beanconqueror-nodo-flame',
);
const UNARCHIVE = entry(A.UNARCHIVE, 'BEANS_UNARCHIVE', 'arrow-undo-outline');

/**
 * The main action of a green bean: roasting it, also when it is used up,
 * since the stock may be recorded wrong; taking an archived one back.
 */
export function greenBeanMain(
  greenBean: Pick<MenuGreenBean, 'finished'>,
): GreenBeanActionEntry {
  return greenBean.finished ? UNARCHIVE : ROAST;
}

/** The bar of an opened card before its "…": details and the main action. */
export function greenBeanBar(
  greenBean: Pick<MenuGreenBean, 'finished'>,
): GreenBeanActionEntry[] {
  return [DETAIL, greenBeanMain(greenBean)];
}

const GREEN_BEAN_SHEET: SheetOrder<GREEN_BEAN_ACTION> = {
  head: [A.DETAIL, A.EDIT],
  byUse: [A.TRANSFER_ROAST, A.REPEAT, A.PHOTO_GALLERY],
  end: [A.BEANS_CONSUMED, A.UNARCHIVE, A.DELETE],
};

/**
 * The sheet "More actions" of a green bean in the order of every sheet of
 * an object (`sheetGroups`). A used-up green bean is archived like any
 * other. In the details (`inDetail`) the bar edits, so details and editing
 * fall away; roasting stays, as brewing does in the sheet of a bean. An
 * archived one is not roasted: taking it out of the archive stands where
 * archiving would.
 */
export function greenBeanMenu(
  greenBean: MenuGreenBean,
  inDetail: boolean,
): GreenBeanActionEntry[][] {
  const archived = !!greenBean.finished;
  const rows: [GreenBeanActionEntry, boolean][] = [
    [DETAIL, !inDetail],
    [entry(A.EDIT, 'EDIT', 'create-outline'), !inDetail],
    [UNARCHIVE, archived],
    [ROAST, !archived],
    [
      entry(
        A.REPEAT,
        'BEAN_ACTION_REBUY',
        'beanconqueror-nodo-shopping-bag-plus',
      ),
      true,
    ],
    [
      entry(
        A.PHOTO_GALLERY,
        'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        'images-outline',
      ),
      (greenBean.attachments?.length ?? 0) > 0,
    ],
    [entry(A.BEANS_CONSUMED, 'BEANS_CONSUMED', 'archive-outline'), !archived],
    [{ ...entry(A.DELETE, 'DELETE', 'trash-outline'), danger: true }, true],
  ];
  return sheetGroups(
    rows.filter(([, shown]) => shown).map(([action]) => action),
    GREEN_BEAN_SHEET,
  );
}
