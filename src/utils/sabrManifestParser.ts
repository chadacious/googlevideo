export type RawSabrFormat = Record<string, unknown>;

export type SabrManifestMetadata = {
  streamingData?: {
    adaptiveFormats?: RawSabrFormat[];
    serverAbrStreamingUrl?: string;
    ustreamerConfig?: string;
    clientInfo?: Record<string, unknown>;
    poToken?: string;
  };
  adaptiveFormats?: RawSabrFormat[];
  serverAbrStreamingUrl?: string;
  ustreamerConfig?: string;
  playerConfig?: {
    mediaCommonConfig?: {
      mediaUstreamerRequestConfig?: {
        videoPlaybackUstreamerConfig?: string;
      };
    };
    clientInfo?: Record<string, unknown>;
  };
  clientInfo?: Record<string, unknown>;
  poToken?: string;
};

export type SabrManifestMetadataByScope = Record<string, SabrManifestMetadata>;

export const SABR_SCHEME = 'urn:youtube:sabr';
export const ROOT_SCOPE = 'root';

const decodeBase64Json = (value: string): SabrManifestMetadata => {
  const cleaned = value.replace(/\s+/g, '');
  const padded = cleaned + '='.repeat((4 - (cleaned.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const decoded = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(decoded);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('[SABR] Supplemental property payload is not an object');
  }
  return parsed as SabrManifestMetadata;
};

const getMatchingSupplementalProperties = (parent: Element | null): Element[] => (
  Array.from(parent?.children ?? []).filter(
    (child) => child.localName === 'SupplementalProperty'
      && child.getAttribute('schemeIdUri') === SABR_SCHEME
  )
);

/**
 * Parses SABR manifest metadata scoped by `root` (MPD-level) and Period IDs.
 * Expects a well-formed DASH MPD with SABR SupplementalProperty entries; throws on failures.
 */
export const parseSabrManifestMetadataByScope = (
  manifest: string
): SabrManifestMetadataByScope => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(manifest, 'application/xml');
  const mpdElement = doc.querySelector('MPD');
  const metadataByScope: SabrManifestMetadataByScope = {};

  const addMetadata = (scope: string, value: string | null) => {
    if (!value) throw new Error(`[SABR] Missing value for scope ${scope}`);
    metadataByScope[scope] = decodeBase64Json(value);
  };

  getMatchingSupplementalProperties(mpdElement).forEach((property) => {
    addMetadata(ROOT_SCOPE, property.getAttribute('value'));
  });

  doc.querySelectorAll('Period').forEach((period, index) => {
    const rawId = period.getAttribute('id');
    const periodId = rawId || `period-${index}`;
    const periodProperty = getMatchingSupplementalProperties(period).shift();
    if (periodProperty) {
      addMetadata(periodId, periodProperty.getAttribute('value'));
    }
  });

  if (!Object.keys(metadataByScope).length) {
    throw new Error('[SABR] No SABR metadata found in manifest');
  }

  return metadataByScope;
};

export default parseSabrManifestMetadataByScope;
