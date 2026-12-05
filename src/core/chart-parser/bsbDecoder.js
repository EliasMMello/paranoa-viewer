/**
 * Decodificador BSB (.KAP) nativo para navegador (ES2022).
 * Suporta cabeçalho BSB v2/v3, paletas RGB/DAY/DSK/NGT, pontos REF/DTM e raster RLE BSB.
 *
 * @typedef {import('./index.js').ChartPalette} ChartPalette
 * @typedef {import('./index.js').ParsedChartMetadata} ParsedChartMetadata
 *
 * @typedef {Object} DecodedBsbChart
 * @property {ParsedChartMetadata} metadata
 * @property {number} width
 * @property {number} height
 * @property {Uint8Array} indexedPixels
 * @property {Record<'RGB' | 'DAY' | 'DSK' | 'NGT', Uint32Array>} palettesRgba
 * @property {readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]]} corners
 */

/**
 * Converte latitude WGS-84 para coordenada Y em projeção Mercator (em graus equivalentes).
 * @param {number} lat
 * @returns {number}
 */
function latToMercatorY(lat) {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const rad = (clamped * Math.PI) / 180;
  return (Math.log(Math.tan(Math.PI / 4 + rad / 2)) * 180) / Math.PI;
}

/**
 * Converte coordenada Y Mercator de volta para latitude WGS-84.
 * @param {number} y
 * @returns {number}
 */
function mercatorYToLat(y) {
  const rad = (y * Math.PI) / 180;
  return ((2 * Math.atan(Math.exp(rad)) - Math.PI / 2) * 180) / Math.PI;
}

/**
 * Resolve sistema linear 3x3 por eliminação gaussiana com pivoteamento parcial.
 * @param {number[][]} matrix
 * @param {number[]} rhs
 * @returns {number[] | null}
 */
function solveLinear3x3(matrix, rhs) {
  const a = matrix.map((row, i) => [...row, rhs[i] ?? 0]);

  for (let col = 0; col < 3; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(a[col][col]);
    for (let row = col + 1; row < 3; row++) {
      const candidate = Math.abs(a[row][col]);
      if (candidate > maxVal) {
        maxVal = candidate;
        pivotRow = row;
      }
    }

    if (maxVal < 1e-12) {
      return null;
    }

    if (pivotRow !== col) {
      const tmp = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = tmp;
    }

    const pivot = a[col][col];
    for (let j = col; j < 4; j++) {
      a[col][j] /= pivot;
    }

    for (let row = 0; row < 3; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = col; j < 4; j++) {
        a[row][j] -= factor * a[col][j];
      }
    }
  }

  return [a[0][3], a[1][3], a[2][3]];
}

/**
 * Calcula os 4 cantos geográficos [topLeft, topRight, bottomRight, bottomLeft] em WGS-84.
 * @param {number} width
 * @param {number} height
 * @param {readonly { pixelX: number, pixelY: number, coordinates: readonly [number, number] }[]} refPoints
 * @returns {readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]]}
 */
export function computeChartCorners(width, height, refPoints) {
  if (refPoints.length < 2) {
    throw new Error(
      'A carta .KAP não possui pontos de referência (REF/) suficientes para georreferenciamento.'
    );
  }

  if (refPoints.length >= 3) {
    // Ajuste afim por mínimos quadrados em espaço Mercator: (px, py) -> (mx, my)
    const ata = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const atx = [0, 0, 0];
    const aty = [0, 0, 0];

    for (const ref of refPoints) {
      const px = ref.pixelX;
      const py = ref.pixelY;
      const mx = ref.coordinates[0];
      const my = latToMercatorY(ref.coordinates[1]);
      const v = [1, px, py];

      for (let r = 0; r < 3; r++) {
        atx[r] += v[r] * mx;
        aty[r] += v[r] * my;
        for (let c = 0; c < 3; c++) {
          ata[r][c] += v[r] * v[c];
        }
      }
    }

    const coefX = solveLinear3x3(ata, atx);
    const coefY = solveLinear3x3(ata, aty);

    if (coefX && coefY) {
      /** @param {number} px @param {number} py */
      const projectCorner = (px, py) => {
        const lng = coefX[0] + coefX[1] * px + coefX[2] * py;
        const my = coefY[0] + coefY[1] * px + coefY[2] * py;
        return /** @type {const} */ ([lng, mercatorYToLat(my)]);
      };

      return [
        projectCorner(0, 0),
        projectCorner(width, 0),
        projectCorner(width, height),
        projectCorner(0, height),
      ];
    }
  }

  // Fallback para 2 pontos REF (ou pontos colineares): escala + translação ortogonal
  const p0 = refPoints[0];
  const p1 = refPoints[refPoints.length - 1];
  const dxPx = p1.pixelX - p0.pixelX;
  const dyPx = p1.pixelY - p0.pixelY;
  const mx0 = p0.coordinates[0];
  const my0 = latToMercatorY(p0.coordinates[1]);
  const mx1 = p1.coordinates[0];
  const my1 = latToMercatorY(p1.coordinates[1]);

  if (Math.abs(dxPx) < 1e-6 || Math.abs(dyPx) < 1e-6) {
    throw new Error('Pontos REF/ colineares não permitem calcular a extensão da carta.');
  }

  const scaleX = (mx1 - mx0) / dxPx;
  const scaleY = (my1 - my0) / dyPx;

  /** @param {number} px @param {number} py */
  const projectSimple = (px, py) => {
    const lng = mx0 + (px - p0.pixelX) * scaleX;
    const my = my0 + (py - p0.pixelY) * scaleY;
    return /** @type {const} */ ([lng, mercatorYToLat(my)]);
  };

  return [
    projectSimple(0, 0),
    projectSimple(width, 0),
    projectSimple(width, height),
    projectSimple(0, height),
  ];
}

/**
 * Converte R, G, B, A em inteiro Uint32 little-endian compatível com ImageData.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @param {number} [a]
 * @returns {number}
 */
function packRgba(r, g, b, a = 255) {
  return ((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
}

/**
 * Gera fallback de paleta DSK ou NGT a partir da paleta base caso o .KAP não forneça.
 * @param {Uint32Array} basePalette
 * @param {'DSK' | 'NGT'} target
 * @returns {Uint32Array}
 */
function derivePalette(basePalette, target) {
  const out = new Uint32Array(256);
  for (let i = 1; i < 256; i++) {
    const c = basePalette[i];
    if (c === 0) continue;
    const r = c & 0xff;
    const g = (c >> 8) & 0xff;
    const b = (c >> 16) & 0xff;

    if (target === 'DSK') {
      out[i] = packRgba(Math.round(r * 0.62), Math.round(g * 0.65), Math.round(b * 0.72), 255);
    } else {
      const lum = Math.round(r * 0.45 + g * 0.35 + b * 0.15);
      out[i] = packRgba(Math.min(255, Math.round(lum * 0.85)), Math.round(lum * 0.12), Math.round(lum * 0.12), 255);
    }
  }
  return out;
}

/**
 * Localiza o fim do cabeçalho ASCII (0x1A 0x00 ou fallback 0x1A).
 * @param {Uint8Array} bytes
 * @returns {{ headerEnd: number, depthOffset: number, rasterOffset: number }}
 */
function findHeaderEnd(bytes) {
  for (let i = 0; i < bytes.length - 2; i++) {
    if (bytes[i] === 0x1a && bytes[i + 1] === 0x00) {
      return { headerEnd: i, depthOffset: i + 2, rasterOffset: i + 3 };
    }
  }
  for (let i = 0; i < bytes.length - 1; i++) {
    if (bytes[i] === 0x1a) {
      return { headerEnd: i, depthOffset: i + 1, rasterOffset: i + 2 };
    }
  }
  return { headerEnd: -1, depthOffset: -1, rasterOffset: -1 };
}

/**
 * Decodifica completamente um arquivo BSB (.KAP) em memória.
 * @param {string} fileName
 * @param {Uint8Array} kapBytes
 * @returns {DecodedBsbChart}
 */
export function decodeBsbKap(fileName, kapBytes) {
  const { headerEnd, depthOffset, rasterOffset } = findHeaderEnd(kapBytes);
  if (headerEnd < 0) {
    throw new Error('Cabeçalho BSB inválido: marcador binário 0x1A 0x00 não encontrado.');
  }

  const rawHeader = new TextDecoder('latin1').decode(kapBytes.subarray(0, headerEnd));
  // Desdobra linhas de continuação do formato BSB (ex: ",\r\n    RA=...")
  const unfolded = rawHeader
    .replace(/\r\n/g, '\n')
    .replace(/\n[ \t]+/g, ' ');
  const lines = unfolded.split('\n');

  let chartNumber = '2792';
  let title = 'Carta 2792';
  let width = 0;
  let height = 0;
  let scale;
  let datum = 'WGS-84';
  let ifmBits = 0;
  let dtmLatDeg = 0;
  let dtmLonDeg = 0;

  /** @type {{ id: number, pixelX: number, pixelY: number, rawLat: number, rawLon: number }[]} */
  const rawRefs = [];

  /** @type {Record<'RGB' | 'DAY' | 'DSK' | 'NGT', Uint32Array>} */
  const palettesRgba = {
    RGB: new Uint32Array(256),
    DAY: new Uint32Array(256),
    DSK: new Uint32Array(256),
    NGT: new Uint32Array(256),
  };

  let hasDay = false;
  let hasDsk = false;
  let hasNgt = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('BSB/') || line.startsWith('CHT/')) {
      const nuMatch = /NU=([^,\r\n]+)/i.exec(line);
      if (nuMatch) chartNumber = nuMatch[1].trim();

      const naMatch = /NA=([^,\r\n]+)/i.exec(line);
      if (naMatch) title = naMatch[1].trim();

      const raMatch = /RA=(\d+)\s*,\s*(\d+)/i.exec(line);
      if (raMatch) {
        width = Number.parseInt(raMatch[1], 10);
        height = Number.parseInt(raMatch[2], 10);
      }
    } else if (line.startsWith('KNP/')) {
      const scMatch = /SC=(\d+)/i.exec(line);
      if (scMatch) scale = Number.parseInt(scMatch[1], 10);

      const gdMatch = /GD=([^,\r\n]+)/i.exec(line);
      if (gdMatch) datum = gdMatch[1].trim();
    } else if (line.startsWith('IFM/')) {
      const bits = Number.parseInt(line.slice(4).trim(), 10);
      if (Number.isFinite(bits) && bits >= 1 && bits <= 7) {
        ifmBits = bits;
      }
    } else if (line.startsWith('DTM/')) {
      const parts = line.slice(4).split(',');
      const latSec = Number.parseFloat(parts[0] ?? '0');
      const lonSec = Number.parseFloat(parts[1] ?? '0');
      if (Number.isFinite(latSec) && Number.isFinite(lonSec)) {
        dtmLatDeg = latSec / 3600;
        dtmLonDeg = lonSec / 3600;
      }
    } else if (line.startsWith('REF/')) {
      const parts = line.slice(4).split(',').map((s) => Number.parseFloat(s.trim()));
      if (parts.length >= 5 && parts.slice(0, 5).every((n) => Number.isFinite(n))) {
        rawRefs.push({
          id: parts[0],
          pixelX: parts[1],
          pixelY: parts[2],
          rawLat: parts[3],
          rawLon: parts[4],
        });
      }
    } else if (
      line.startsWith('RGB/') ||
      line.startsWith('DAY/') ||
      line.startsWith('DSK/') ||
      line.startsWith('NGT/')
    ) {
      const tag = /** @type {'RGB' | 'DAY' | 'DSK' | 'NGT'} */ (line.slice(0, 3));
      const parts = line.slice(4).split(',').map((s) => Number.parseInt(s.trim(), 10));
      if (parts.length >= 4 && parts.slice(0, 4).every((n) => Number.isFinite(n))) {
        const [idx, r, g, b] = parts;
        if (idx >= 1 && idx < 256) {
          palettesRgba[tag][idx] = packRgba(r, g, b, 255);
          if (tag === 'DAY') hasDay = true;
          if (tag === 'DSK') hasDsk = true;
          if (tag === 'NGT') hasNgt = true;
        }
      }
    }
  }

  if (width <= 0 || height <= 0) {
    throw new Error('Dimensões da carta (RA=largura,altura) ausentes no arquivo .KAP.');
  }

  const referencePoints = rawRefs.map((ref) => ({
    id: ref.id,
    pixelX: ref.pixelX,
    pixelY: ref.pixelY,
    coordinates: /** @type {const} */ ([
      ref.rawLon + dtmLonDeg,
      ref.rawLat + dtmLatDeg,
    ]),
  }));

  const corners = computeChartCorners(width, height, referencePoints);

  if (!hasDay) {
    palettesRgba.DAY.set(palettesRgba.RGB);
  }
  if (!hasDsk) {
    palettesRgba.DSK = derivePalette(palettesRgba.DAY, 'DSK');
  }
  if (!hasNgt) {
    palettesRgba.NGT = derivePalette(palettesRgba.DAY, 'NGT');
  }

  // Byte imediatamente após 0x1A 0x00 indica a profundidade de bits (depth: 1..7)
  let depth = kapBytes[depthOffset];
  if (depth < 1 || depth > 7) {
    depth = ifmBits >= 1 && ifmBits <= 7 ? ifmBits : 7;
  }

  const rasterStart = rasterOffset;
  // Tabela opcional de offsets no final do arquivo (últimos 4 bytes apontam início do índice)
  let rasterEnd = kapBytes.length;
  if (kapBytes.length >= rasterStart + 4) {
    const view = new DataView(
      kapBytes.buffer,
      kapBytes.byteOffset + kapBytes.length - 4,
      4
    );
    const indexTableOffset = view.getUint32(0, false);
    if (
      indexTableOffset > rasterStart &&
      indexTableOffset + 4 <= kapBytes.length &&
      kapBytes.length - indexTableOffset >= height * 4
    ) {
      const firstEntry = new DataView(
        kapBytes.buffer,
        kapBytes.byteOffset + indexTableOffset,
        4
      ).getUint32(0, false);
      if (firstEntry === rasterStart) {
        rasterEnd = indexTableOffset;
      }
    }
  }

  const indexedPixels = decodeBsbScanlines(
    kapBytes,
    rasterStart,
    rasterEnd,
    width,
    height,
    depth
  );

  /** @type {ParsedChartMetadata} */
  const metadata = {
    chartNumber,
    title,
    fileName,
    scale,
    datum: dtmLatDeg !== 0 || dtmLonDeg !== 0 ? `${datum} -> WGS-84` : datum,
    referencePoints,
    palettes: {},
    importedAtIso: new Date().toISOString(),
  };

  return {
    metadata,
    width,
    height,
    indexedPixels,
    palettesRgba,
    corners,
  };
}

/**
 * Decodifica as scanlines RLE do formato binário BSB.
 * @param {Uint8Array} bytes
 * @param {number} startPos
 * @param {number} limit
 * @param {number} width
 * @param {number} height
 * @param {number} depth
 * @returns {Uint8Array}
 */
function decodeBsbScanlines(bytes, startPos, limit, width, height, depth) {
  const pixels = new Uint8Array(width * height);
  const colorShift = 7 - depth;
  const countMask = (1 << colorShift) - 1;

  let pos = startPos;
  let baseRowNum = -1;

  for (let rowIndex = 0; rowIndex < height && pos < limit; rowIndex++) {
    // 1. Número da linha em inteiro variável de 7 bits (big-endian)
    let rowNum = 0;
    let b = 0;
    do {
      if (pos >= limit) break;
      b = bytes[pos++];
      rowNum = (rowNum << 7) | (b & 0x7f);
    } while (b & 0x80);

    if (baseRowNum < 0) {
      baseRowNum = rowNum;
    }

    const mappedRow = rowNum - baseRowNum;
    const y = mappedRow >= 0 && mappedRow < height ? mappedRow : rowIndex;
    const rowOffset = y * width;

    // 2. Runs (cor + comprimento) até sentinela 0x00
    let x = 0;
    while (pos < limit) {
      const firstByte = bytes[pos++];
      if (firstByte === 0) {
        break;
      }

      const colorIndex = (firstByte & 0x7f) >> colorShift;
      let count = firstByte & countMask;
      let cont = firstByte & 0x80;

      while (cont && pos < limit) {
        const nextByte = bytes[pos++];
        count = (count << 7) | (nextByte & 0x7f);
        cont = nextByte & 0x80;
      }

      const runLength = count + 1;
      if (x < width) {
        const endX = Math.min(width, x + runLength);
        pixels.fill(colorIndex, rowOffset + x, rowOffset + endX);
      }
      x += runLength;
    }
  }

  return pixels;
}

/**
 * Obtém o limite seguro de textura WebGL do dispositivo (mínimo 2048, padrão 4096-8192).
 * @returns {number}
 */
function getMaxSafeTextureSize() {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (gl) {
      const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (typeof max === 'number' && max >= 2048) {
        return Math.min(max, 8192);
      }
    }
  } catch {
    // Fallback seguro caso WebGL não responda na sondagem
  }
  return 4096;
}

/**
 * Renderiza os pixels indexados da carta na paleta selecionada como Data URL PNG / Blob URL.
 * Redimensiona proporcionalmente apenas se exceder o limite de textura WebGL da GPU.
 * @param {DecodedBsbChart} chart
 * @param {ChartPalette} paletteKey
 * @returns {Promise<string>} Object URL pronta para uso no MapLibre ImageSource
 */
export async function renderChartToObjectUrl(chart, paletteKey) {
  const palette = chart.palettesRgba[paletteKey] ?? chart.palettesRgba.DAY;
  const maxTex = getMaxSafeTextureSize();
  const scale = Math.min(1, maxTex / Math.max(chart.width, chart.height));
  const outWidth = Math.max(1, Math.round(chart.width * scale));
  const outHeight = Math.max(1, Math.round(chart.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto Canvas 2D indisponível para renderizar a carta.');
  }

  const imageData = ctx.createImageData(outWidth, outHeight);
  const rgba32 = new Uint32Array(imageData.data.buffer);
  const src = chart.indexedPixels;
  const srcW = chart.width;
  const srcH = chart.height;

  if (outWidth === srcW && outHeight === srcH) {
    const total = srcW * srcH;
    for (let i = 0; i < total; i++) {
      rgba32[i] = palette[src[i]] ?? 0;
    }
  } else {
    const xRatio = srcW / outWidth;
    const yRatio = srcH / outHeight;
    for (let y = 0; y < outHeight; y++) {
      const srcRow = Math.min(srcH - 1, Math.floor(y * yRatio)) * srcW;
      const dstRow = y * outWidth;
      for (let x = 0; x < outWidth; x++) {
        const srcX = Math.min(srcW - 1, Math.floor(x * xRatio));
        rgba32[dstRow + x] = palette[src[srcRow + srcX]] ?? 0;
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Falha ao gerar imagem da carta decodificada.'));
        return;
      }
      resolve(URL.createObjectURL(blob));
    }, 'image/png');
  });
}
