/**
 * Item shape and pure helpers shared by client components and the server-only
 * wiki price service (`~/services/osrs-wiki-prices-service.server`).
 */
export interface OSRSItem {
  id: number;
  name: string;
  icon: string;
  price?: number; // GE price for tradeable items
}

/**
 * Formats an item name for use in a Wiki image URL
 * Example: "staff of the dead" -> "Staff_of_the_dead"
 */
const formatItemNameForWiki = (name: string): string =>
  name
    .split(' ')
    .map((word, index) =>
      index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word,
    )
    .join('_');

export const WIKI_IMAGES = 'https://oldschool.runescape.wiki/images';

/** Detail-image URL on the OSRS Wiki for an item name. */
export const wikiItemIconUrl = (name: string): string =>
  `${WIKI_IMAGES}/${formatItemNameForWiki(name)}_detail.png`;

// Items whose wiki image is not at the standard address: most older pets keep their capitals,
// a few pets are filed under one of their colours, and a few items keep a capital of their own.
// Each was checked against the wiki.
const CUSTOM_ICON_FILES: Record<number, string> = {
  12643: 'Pet_Dagannoth_Supreme_detail.png',
  12644: 'Pet_Dagannoth_Prime_detail.png',
  12645: 'Pet_Dagannoth_Rex_detail.png',
  12646: 'Baby_Mole_detail.png',
  12647: 'Kalphite_Princess_detail.png',
  12648: 'Pet_Smoke_Devil_detail.png',
  12649: "Pet_Kree'arra_detail.png",
  12650: 'Pet_General_Graardor_detail.png',
  12651: 'Pet_Zilyana_detail.png',
  12652: "Pet_K'ril_Tsutsaroth_detail.png",
  12653: 'Prince_Black_Dragon_detail.png',
  12655: 'Pet_Kraken_detail.png',
  12703: 'Pet_Penance_Queen_detail.png',
  12921: 'Pet_Snakeling_detail.png',
  13179: "Vet'ion_Jr._detail.png",
  13225: 'TzRek-Jad_detail.png',
  13323: 'Baby_chinchompa_%28grey%29_detail.png',
  13324: 'Baby_chinchompa_%28grey%29_detail.png',
  20659: 'Giant_Squirrel_detail.png',
  20665: 'Rift_guardian_%28fire%29_detail.png',
  21291: 'Jal-Nib-Rek_detail.png',
  22473: "Lil'_Zik_detail.png",
  22746: 'Ikkle_Hydra_%28serpentine%29_detail.png',
  24491: 'Little_Nightmare_detail.png',
  25348: "Lil'_Creator_detail.png",
  27279: 'Thread_of_Elidinis_detail.png',
  27590: 'Muphin_%28ranged%29_detail.png',
  28321: 'Eye_of_the_Duke_detail.png',
  28960: 'Smol_Heredit_detail.png',
  29786: 'Jar_of_Venom_detail.png',
  31285: 'Gull_detail.png',
};

/** An item's inventory sprite, which the wiki files beside its detail picture. */
export const inventorySpriteUrl = (detailUrl: string): string =>
  detailUrl.replace(/_detail\.png$/, '.png');

/** An item's picture: its own address where the wiki files it apart, else the standard one. */
export const itemIconUrl = (itemId: number, name: string): string =>
  CUSTOM_ICON_FILES[itemId]
    ? `${WIKI_IMAGES}/${CUSTOM_ICON_FILES[itemId]}`
    : wikiItemIconUrl(name);
