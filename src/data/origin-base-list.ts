/**
 * The values the origin fields suggest besides the user's own, shipped with
 * the app so they work offline. Each list starts with the most common values:
 * among equally good matches, the earlier one is suggested first. Further
 * spellings find a value but never replace what the user typed or stored.
 */

/** A value with the other spellings that find it. */
export interface BaseValue {
  readonly value: string;
  readonly aliases?: readonly string[];
}

/**
 * Coffee countries by ISO code; their names come in the app language from
 * Intl, and the English name and the code find them too.
 */
export const ORIGIN_COUNTRIES: readonly {
  readonly code: string;
  readonly aliases?: readonly string[];
}[] = [
  { code: 'ET' },
  { code: 'KE' },
  { code: 'CO' },
  { code: 'BR' },
  { code: 'GT' },
  { code: 'HN' },
  { code: 'SV' },
  { code: 'CR' },
  { code: 'PA' },
  { code: 'NI' },
  { code: 'MX' },
  { code: 'PE' },
  { code: 'BO' },
  { code: 'EC' },
  { code: 'RW' },
  { code: 'BI' },
  { code: 'UG' },
  { code: 'TZ' },
  { code: 'CD', aliases: ['Kongo', 'Congo', 'DR Kongo', 'DR Congo'] },
  { code: 'MW' },
  { code: 'ZM' },
  { code: 'YE' },
  { code: 'IN' },
  { code: 'ID' },
  { code: 'PG', aliases: ['PNG'] },
  { code: 'VN' },
  { code: 'LA' },
  { code: 'TH' },
  { code: 'MM', aliases: ['Burma'] },
  { code: 'CN' },
  { code: 'TL', aliases: ['Osttimor', 'East Timor'] },
  { code: 'PH' },
  { code: 'JM' },
  { code: 'HT' },
  { code: 'DO' },
  { code: 'CU' },
  { code: 'PR' },
  { code: 'US', aliases: ['USA', 'Hawaii'] },
  { code: 'VE' },
  { code: 'CM' },
  { code: 'CI', aliases: ['Elfenbeinküste', 'Ivory Coast'] },
  { code: 'MG' },
  { code: 'ZW' },
  { code: 'SA' },
  { code: 'AU' },
  { code: 'NP' },
  { code: 'LK' },
  { code: 'TW' },
  { code: 'MY' },
];

/**
 * Varieties, and the species many write into the variety field. Names of
 * varieties are not translated.
 */
export const ORIGIN_VARIETIES: readonly BaseValue[] = [
  { value: 'Bourbon' },
  { value: 'Typica' },
  { value: 'Caturra' },
  { value: 'Catuaí' },
  { value: 'Mundo Novo' },
  { value: 'Gesha', aliases: ['Geisha'] },
  { value: 'SL28' },
  { value: 'SL34' },
  { value: 'SL14' },
  { value: 'K7' },
  { value: 'Ruiru 11' },
  { value: 'Batian' },
  { value: 'Castillo' },
  { value: 'Colombia' },
  { value: 'Pacamara' },
  { value: 'Pacas' },
  { value: 'Maragogype' },
  { value: 'Villa Sarchi' },
  { value: 'Catimor' },
  { value: 'Sarchimor' },
  { value: 'Parainema' },
  { value: 'Marsellesa' },
  { value: 'Obatã' },
  { value: 'Java' },
  { value: 'Sidra' },
  { value: 'Pink Bourbon' },
  { value: 'Yellow Bourbon' },
  { value: 'Red Bourbon' },
  { value: 'Laurina', aliases: ['Bourbon Pointu'] },
  { value: 'Wush Wush' },
  { value: '74110' },
  { value: '74112' },
  { value: '74158' },
  { value: 'Heirloom', aliases: ['Ethiopian Landrace', 'Landrasse'] },
  { value: 'Kent' },
  { value: 'S795' },
  { value: 'Sigarar Utang' },
  { value: 'Tim Tim' },
  { value: 'Ateng' },
  { value: 'Mokka', aliases: ['Mocha', 'Moka'] },
  { value: 'Icatu' },
  { value: 'Acaiá' },
  { value: 'Arara' },
  { value: 'Tekisic' },
  { value: 'Lempira' },
  { value: 'IHCAFE 90' },
  { value: 'Anacafé 14' },
  { value: 'Centroamericano', aliases: ['H1'] },
  { value: 'Starmaya' },
  { value: 'Typica Mejorado' },
  { value: 'Chiroso' },
  { value: 'Arabica' },
  { value: 'Robusta', aliases: ['Canephora', 'Conilon'] },
  { value: 'Liberica' },
  { value: 'Excelsa' },
  { value: 'Sudan Rume' },
  { value: 'Eugenioides' },
  { value: 'Maracaturra' },
  { value: 'Mibirizi' },
];

/**
 * Processing methods; `key` is the translated name, and the aliases hold the
 * names in other languages, so either finds it.
 */
export const ORIGIN_PROCESSING: readonly {
  readonly key: string;
  readonly aliases: readonly string[];
}[] = [
  {
    key: 'BEAN_PROCESSING.WASHED',
    aliases: ['washed', 'gewaschen', 'lavado'],
  },
  { key: 'BEAN_PROCESSING.NATURAL', aliases: ['natural', 'trocken', 'dry'] },
  { key: 'BEAN_PROCESSING.HONEY', aliases: ['honey', 'Honig', 'miel'] },
  { key: 'BEAN_PROCESSING.WHITE_HONEY', aliases: ['white honey'] },
  { key: 'BEAN_PROCESSING.YELLOW_HONEY', aliases: ['yellow honey'] },
  { key: 'BEAN_PROCESSING.RED_HONEY', aliases: ['red honey'] },
  { key: 'BEAN_PROCESSING.BLACK_HONEY', aliases: ['black honey'] },
  { key: 'BEAN_PROCESSING.PULPED_NATURAL', aliases: ['pulped natural'] },
  {
    key: 'BEAN_PROCESSING.MONSOONED',
    aliases: ['monsooned', 'Monsooned Malabar'],
  },
  {
    key: 'BEAN_PROCESSING.SEMI_WASHED',
    aliases: ['semi-washed', 'halbgewaschen'],
  },
  {
    key: 'BEAN_PROCESSING.WET_HULLED',
    aliases: ['wet-hulled', 'Giling Basah'],
  },
  { key: 'BEAN_PROCESSING.ANAEROBIC', aliases: ['anaerobic', 'anaerob'] },
  {
    key: 'BEAN_PROCESSING.CARBONIC_MACERATION',
    aliases: ['carbonic maceration'],
  },
  {
    key: 'BEAN_PROCESSING.DOUBLE_FERMENTATION',
    aliases: ['double fermentation', 'doppelt fermentiert'],
  },
  { key: 'BEAN_PROCESSING.THERMAL_SHOCK', aliases: ['thermal shock'] },
  { key: 'BEAN_PROCESSING.INFUSED', aliases: ['infused'] },
];
