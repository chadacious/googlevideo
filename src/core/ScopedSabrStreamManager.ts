import { SabrStream } from './SabrStream.js';
import { buildSabrFormat } from '../utils/shared.js';
import type { FetchFunction, FormatStream } from '../types/shared.js';
import type { SabrManifestMetadataByScope } from '../utils/sabrManifestParser.js';
import type { SabrStreamConfig } from '../types/sabrStreamTypes.js';

type ScopedStreamConfig = Omit<SabrStreamConfig, 'serverAbrStreamingUrl' | 'videoPlaybackUstreamerConfig' | 'clientInfo' | 'poToken' | 'formats'> & {
  manifestMetadataByScope: SabrManifestMetadataByScope;
};

/**
 * Manages a set of SabrStream instances keyed by scope.
 * Each scope gets its own SABR configuration and request numbering.
 */
export class ScopedSabrStreamManager {
  private readonly manifestMetadataByScope: SabrManifestMetadataByScope;
  private readonly fetchFn?: FetchFunction;
  private readonly durationMs?: number;
  private streams = new Map<string, SabrStream>();

  constructor(config: ScopedStreamConfig) {
    this.manifestMetadataByScope = config.manifestMetadataByScope;
    this.fetchFn = config.fetch;
    this.durationMs = config.durationMs;
  }

  /**
   * Returns an existing stream for the scope or creates one with scoped SABR metadata.
   * @param scopeId - SABR scope identifier (e.g., root, ad-xyz).
   */
  public getStream(scopeId: string): SabrStream {
    const existing = this.streams.get(scopeId);
    if (existing) return existing;

    const metadata = this.manifestMetadataByScope[scopeId];
    if (!metadata) {
      throw new Error(`No SABR metadata for scope ${scopeId}`);
    }

    const streamingData = metadata.streamingData ?? {};
    const rawAdaptiveFormats = streamingData.adaptiveFormats ?? metadata.adaptiveFormats;
    const serverAbrStreamingUrl = streamingData.serverAbrStreamingUrl ?? metadata.serverAbrStreamingUrl;
    const ustreamerConfig = metadata.ustreamerConfig
      ?? streamingData.ustreamerConfig
      ?? metadata.playerConfig?.mediaCommonConfig?.mediaUstreamerRequestConfig?.videoPlaybackUstreamerConfig;
    const clientInfo = metadata.clientInfo ?? streamingData.clientInfo ?? metadata.playerConfig?.clientInfo;
    const poToken = metadata.poToken ?? streamingData.poToken;

    if (!rawAdaptiveFormats?.length) {
      throw new Error(`Missing adaptive formats for scope ${scopeId}`);
    }
    if (!serverAbrStreamingUrl) {
      throw new Error(`Missing server ABR streaming URL for scope ${scopeId}`);
    }
    if (!ustreamerConfig) {
      throw new Error(`Missing uStreamer config for scope ${scopeId}`);
    }

    const formats = rawAdaptiveFormats.map((format) => buildSabrFormat(format as unknown as FormatStream));

    const stream = new SabrStream({
      fetch: this.fetchFn,
      serverAbrStreamingUrl,
      videoPlaybackUstreamerConfig: ustreamerConfig,
      clientInfo,
      poToken,
      durationMs: this.durationMs,
      formats
    });

    this.streams.set(scopeId, stream);
    return stream;
  }

  /**
   * Disposes and removes a scoped stream.
   */
  public disposeScope(scopeId: string) {
    const stream = this.streams.get(scopeId);
    if (stream) {
      stream.abort();
      this.streams.delete(scopeId);
    }
  }

  /**
   * Disposes all scoped streams.
   */
  public disposeAll() {
    for (const scopeId of this.streams.keys()) {
      this.disposeScope(scopeId);
    }
  }
}
