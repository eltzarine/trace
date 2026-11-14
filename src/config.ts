/* Services externes utilisés par l'appli. Tous gratuits et sans clé. */

export const DEFAULT_CENTER: [number, number] = [49.1606, 1.333]; // Gaillon
export const DEFAULT_ZOOM = 14;

const IGN_WMTS =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal&TILEMATRIXSET=PM' +
  '&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';

export interface BaseLayer {
  id: string;
  name: string;
  url: string;
  maxZoom: number;
  maxNativeZoom: number;
  attribution: string;
}

export const BASE_LAYERS: BaseLayer[] = [
  {
    id: 'plan-ign',
    name: 'Plan IGN',
    url: IGN_WMTS + '&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&FORMAT=image/png',
    maxZoom: 19,
    maxNativeZoom: 19,
    attribution: '© <a href="https://www.ign.fr/">IGN</a>',
  },
  {
    id: 'photo-ign',
    name: 'Photos aériennes',
    url: IGN_WMTS + '&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&FORMAT=image/jpeg',
    maxZoom: 19,
    maxNativeZoom: 19,
    attribution: '© <a href="https://www.ign.fr/">IGN</a>',
  },
  {
    id: 'osm',
    name: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxZoom: 19,
    maxNativeZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">contributeurs OpenStreetMap</a>',
  },
];

export const VALHALLA_URL = 'https://valhalla1.openstreetmap.de';
/** Règle du serveur public FOSSGIS : au plus une requête par seconde. */
export const VALHALLA_MIN_INTERVAL_MS = 1100;

export const BROUTER_URL = 'https://brouter.de/brouter';
export const BROUTER_PROFILE = 'hiking-mountain';
export const BROUTER_MIN_INTERVAL_MS = 1100;

export const IGN_ALTI_URL = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json';
export const IGN_ALTI_RESOURCE = 'ign_rge_alti_wld';
/** Limite IGN : 5 requêtes par seconde par adresse IP ; on garde de la marge. */
export const IGN_ALTI_MIN_INTERVAL_MS = 250;
export const IGN_ALTI_CHUNK = 100;

/** Un point d'altitude tous les 20 m le long du parcours. */
export const ELEVATION_STEP_M = 20;
/** Seuil anti-bruit pour le dénivelé (hystérésis). */
export const ELEVATION_THRESHOLD_M = 3;

export const REQUEST_TIMEOUT_MS = 15000;
