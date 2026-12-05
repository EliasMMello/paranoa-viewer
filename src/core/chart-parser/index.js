import { unzipSync } from 'fflate';
import { del, get, set } from 'idb-keyval';
import { decodeBsbKap, renderChartToObjectUrl } from './bsbDecoder.js';

/**
 * @typedef {'DAY' | 'DSK' | 'NGT'} ChartPalette
 * @typedef {import('./bsbDecoder.js').DecodedBsbChart} DecodedBsbChart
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
 * Descompacta .zip/.kap localmente com fflate, decodifica o raster BSB e persiste no IndexedDB.
 */
export class ChartParserService {
  /**
   * @param {File} file
   * @returns {Promise<DecodedBsbChart>}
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

    const decoded = decodeBsbKap(kapFileName, kapBytes);

    /** @type {ChartStorageRecord} */
    const record = {
      id: CHART_STORAGE_KEY,
      metadata: decoded.metadata,
      // Armazenado exclusivamente no IndexedDB local do dispositivo (regra BYOC).
      rawKapBytes: kapBytes,
    };

    await set(CHART_STORAGE_KEY, record);
    return decoded;
  }

  /**
   * Recarrega e decodifica a carta previamente armazenada no IndexedDB local.
   * @returns {Promise<DecodedBsbChart | null>}
   */
  async loadSavedChart() {
    /** @type {ChartStorageRecord | undefined} */
    const record = await get(CHART_STORAGE_KEY);
    if (!record?.rawKapBytes) {
      return null;
    }

    return decodeBsbKap(record.metadata.fileName, record.rawKapBytes);
  }

  /**
   * @param {DecodedBsbChart} chart
   * @param {ChartPalette} palette
   * @returns {Promise<string>}
   */
  async renderChartImageUrl(chart, palette) {
    return renderChartToObjectUrl(chart, palette);
  }

  /**
   * @returns {Promise<void>}
   */
  async clearSavedChart() {
    await del(CHART_STORAGE_KEY);
  }
}
