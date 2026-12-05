import { unzipSync } from 'fflate';
import { del, get, set } from 'idb-keyval';

/**
 * @typedef {'DAY' | 'DSK' | 'NGT'} ChartPalette
 *
 * @typedef {Object} BsbReferencePoint
 * @property {number} id
 * @property {number} pixelX
 * @property {number} pixelY
 * @property {readonly [number, number]} coordinates Coordenada WGS-84 [longitude, latitude]
 *
 * @typedef {Object} ParsedChartMetadata
 * @property {string} chartNumber
 * @property {string} title
 * @property {string} fileName
 * @property {number=} scale
 * @property {string=} datum
 * @property {readonly BsbReferencePoint[]} referencePoints
 * @property {Record<string, unknown>} palettes
 * @property {string} importedAtIso
 *
 * @typedef {Object} ChartStorageRecord
 * @property {string} id
 * @property {ParsedChartMetadata} metadata
 * @property {Uint8Array=} rawKapBytes
 */

const CHART_STORAGE_KEY = 'paranoa-viewer:chart-2792';

/** @type {readonly ChartPalette[]} */
export const PALETTE_ORDER = ['DAY', 'DSK', 'NGT'];

/** @type {Record<ChartPalette, string>} */
export const PALETTE_LABELS = {
  DAY: 'DAY',
  DSK: 'DSK',
  NGT: 'NGT',
};

/**
 * Gerenciador BYOC (Bring Your Own Chart) para a Carta 2792.
 * Fase 1: Valida pacotes .zip/.kap localmente com fflate e persiste metadados no IndexedDB.
 * Fase 2: Implementará o parser binário completo do formato raster BSB (.kap).
 */
export class ChartParserService {
  /**
   * @param {File} file
   * @returns {Promise<ParsedChartMetadata>}
   */
  async importFile(file) {
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.zip') && !lowerName.endsWith('.kap')) {
      throw new Error('Formato inválido. Selecione um arquivo .ZIP ou .KAP da Carta 2792.');
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    let kapFileName = file.name;
    let kapBytes = buffer;

    if (lowerName.endsWith('.zip')) {
      const entries = unzipSync(buffer);
      const kapEntryName = Object.keys(entries).find((name) =>
        name.toLowerCase().endsWith('.kap')
      );

      if (!kapEntryName || !entries[kapEntryName]) {
        throw new Error('Nenhum arquivo .KAP encontrado dentro do pacote .ZIP selecionado.');
      }

      kapFileName = kapEntryName.split('/').pop() ?? kapEntryName;
      kapBytes = entries[kapEntryName];
    }

    const metadata = this.extractPlaceholderMetadata(kapFileName, kapBytes);

    /** @type {ChartStorageRecord} */
    const record = {
      id: CHART_STORAGE_KEY,
      metadata,
      rawKapBytes: kapBytes,
    };

    await set(CHART_STORAGE_KEY, record);
    return metadata;
  }

  /**
   * @returns {Promise<ParsedChartMetadata | null>}
   */
  async loadSavedChart() {
    /** @type {ChartStorageRecord | undefined} */
    const record = await get(CHART_STORAGE_KEY);
    return record?.metadata ?? null;
  }

  /**
   * @returns {Promise<void>}
   */
  async clearSavedChart() {
    await del(CHART_STORAGE_KEY);
  }

  /**
   * @param {string} fileName
   * @param {Uint8Array} kapBytes
   * @returns {ParsedChartMetadata}
   */
  extractPlaceholderMetadata(fileName, kapBytes) {
    const previewLength = Math.min(kapBytes.byteLength, 4096);
    const headerPreview = new TextDecoder('latin1').decode(
      kapBytes.subarray(0, previewLength)
    );

    const chartNumberMatch = /NU=(\d+)/i.exec(headerPreview);
    const nameMatch = /NA=([^,\r\n]+)/i.exec(headerPreview);
    const scaleMatch = /SC=(\d+)/i.exec(headerPreview);

    return {
      chartNumber: chartNumberMatch?.[1] ?? '2792',
      title: nameMatch?.[1]?.trim() ?? 'Carta 2792 (Aguardando decodificação Fase 2)',
      fileName,
      scale: scaleMatch?.[1] ? Number.parseInt(scaleMatch[1], 10) : undefined,
      datum: 'WGS-84',
      referencePoints: [],
      palettes: {},
      importedAtIso: new Date().toISOString(),
    };
  }
}
