import maplibregl from 'maplibre-gl';
import { ParanoaLayersManager } from '../../../js/layers.js';

/**
 * @typedef {'north-up' | 'course-up'} OrientationMode
 * @typedef {import('../../core/chart-parser/index.js').ChartPalette} ChartPalette
 * @typedef {import('../../core/geofencing/GeofencingEngine.js').LayerMode} LayerMode
 * @typedef {import('../../core/gps/GpsService.js').GpsTelemetry} GpsTelemetry
 * @typedef {import('../../../js/layers.js').FeatureProperties} FeatureProperties
 * @typedef {readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]]} ChartCorners
 */

export const PARANOA_DEFAULT_CENTER = /** @type {const} */ ([-47.835, -15.815]);
export const PARANOA_DEFAULT_ZOOM = 12;

const CHART_SOURCE_ID = 'chart-2792-raster';
const CHART_LAYER_ID = 'chart-2792-layer';

function buildParanoaGraticule() {
  const features = [];
  const minLng = -47.92;
  const maxLng = -47.74;
  const minLat = -15.89;
  const maxLat = -15.74;
  const step = 0.01;

  for (let lng = minLng; lng <= maxLng + 0.0001; lng += step) {
    const roundedLng = Number(lng.toFixed(4));
    features.push({
      type: 'Feature',
      properties: { kind: 'meridian' },
      geometry: {
        type: 'LineString',
        coordinates: [
          [roundedLng, minLat],
          [roundedLng, maxLat],
        ],
      },
    });
  }

  for (let lat = minLat; lat <= maxLat + 0.0001; lat += step) {
    const roundedLat = Number(lat.toFixed(4));
    features.push({
      type: 'Feature',
      properties: { kind: 'parallel' },
      geometry: {
        type: 'LineString',
        coordinates: [
          [minLng, roundedLat],
          [maxLng, roundedLat],
        ],
      },
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

function createProvisionalStyle() {
  return {
    version: 8,
    name: 'paranoa-provisional-dark',
    sources: {
      'paranoa-graticule': {
        type: 'geojson',
        data: buildParanoaGraticule(),
      },
      'vessel-position': {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      },
    },
    layers: [
      {
        id: 'background-base',
        type: 'background',
        paint: {
          'background-color': '#0b1524',
        },
      },
      {
        id: 'graticule-lines',
        type: 'line',
        source: 'paranoa-graticule',
        paint: {
          'line-color': '#1e3a5f',
          'line-width': 1,
          'line-opacity': 0.55,
          'line-dasharray': [3, 3],
        },
      },
      {
        id: 'vessel-accuracy-halo',
        type: 'circle',
        source: 'vessel-position',
        paint: {
          'circle-radius': 18,
          'circle-color': '#38bdf8',
          'circle-opacity': 0.22,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#38bdf8',
          'circle-stroke-opacity': 0.65,
        },
      },
      {
        id: 'vessel-marker-core',
        type: 'circle',
        source: 'vessel-position',
        paint: {
          'circle-radius': 7,
          'circle-color': '#facc15',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#020617',
        },
      },
    ],
  };
}

export class ParanoaMap {
  /** @type {maplibregl.Map} */
  map;

  /** @type {ResizeObserver | null} */
  resizeObserver = null;

  /** @type {OrientationMode} */
  orientationMode = 'north-up';

  /** @type {LayerMode} */
  layerMode = 'navigation';

  /** @type {ChartPalette} */
  palette = 'DAY';

  isLoaded = false;

  /** @type {GpsTelemetry | null} */
  pendingTelemetry = null;

  /** @type {{ imageUrl: string, corners: ChartCorners, fitToChart: boolean } | null} */
  pendingChartOverlay = null;

  /** @type {string | null} */
  activeChartObjectUrl = null;

  /** @type {ParanoaLayersManager | null} */
  layersManager = null;

  /**
   * @param {{
   *   container: HTMLElement;
   *   initialLayerMode?: LayerMode;
   *   onBearingChange?: (bearingDeg: number) => void;
   *   onUserInteraction?: () => void;
   *   onFeatureSelect?: (props: FeatureProperties) => void;
   *   onDataLoaded?: (datasets: Record<string, GeoJSON.FeatureCollection>) => void;
   *   onDataError?: (error: unknown) => void;
   * }} options
   */
  constructor(options) {
    this.layerMode = options.initialLayerMode ?? 'navigation';
    this.map = new maplibregl.Map({
      container: options.container,
      style: createProvisionalStyle(),
      center: [PARANOA_DEFAULT_CENTER[0], PARANOA_DEFAULT_CENTER[1]],
      zoom: PARANOA_DEFAULT_ZOOM,
      bearing: 0,
      pitch: 0,
      pitchWithRotate: false,
      dragRotate: true,
      touchZoomRotate: true,
      attributionControl: false,
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.map.resize();
      });
      this.resizeObserver.observe(options.container);
    }

    this.map.on('load', () => {
      this.isLoaded = true;
      this.map.resize();
      this.applyPaletteColors(this.palette);

      this.layersManager = new ParanoaLayersManager({
        map: this.map,
        initialProfile: this.layerMode,
        onFeatureSelect: options.onFeatureSelect,
        onDataLoaded: options.onDataLoaded,
      });

      void this.layersManager.loadAndMountAll().catch((err) => {
        console.error('Erro ao carregar camadas GeoJSON:', err);
        options.onDataError?.(err);
      });

      if (this.pendingChartOverlay) {
        const pending = this.pendingChartOverlay;
        this.pendingChartOverlay = null;
        this.setChartOverlay(pending.imageUrl, pending.corners, pending.fitToChart);
      }

      if (this.pendingTelemetry) {
        this.updateVesselPosition(this.pendingTelemetry);
      }
    });

    this.map.on('rotate', () => {
      options.onBearingChange?.(this.map.getBearing());
    });

    this.map.on('dragstart', () => {
      options.onUserInteraction?.();
    });
  }

  /**
   * Exibe ou atualiza a camada georreferenciada da Carta Náutica 2792.
   * @param {string} imageUrl
   * @param {ChartCorners} corners [topLeft, topRight, bottomRight, bottomLeft] em WGS-84
   * @param {boolean} [fitToChart]
   */
  setChartOverlay(imageUrl, corners, fitToChart = false) {
    if (!this.isLoaded) {
      if (this.pendingChartOverlay && this.pendingChartOverlay.imageUrl !== imageUrl) {
        URL.revokeObjectURL(this.pendingChartOverlay.imageUrl);
      }
      this.pendingChartOverlay = { imageUrl, corners, fitToChart };
      return;
    }

    const coordinates = corners.map((c) => [c[0], c[1]]);
    const existingSource = this.map.getSource(CHART_SOURCE_ID);

    if (existingSource && typeof existingSource.updateImage === 'function') {
      existingSource.updateImage({
        url: imageUrl,
        coordinates,
      });
    } else {
      this.map.addSource(CHART_SOURCE_ID, {
        type: 'image',
        url: imageUrl,
        coordinates,
      });

      this.map.addLayer(
        {
          id: CHART_LAYER_ID,
          type: 'raster',
          source: CHART_SOURCE_ID,
          paint: {
            'raster-opacity': 1,
            'raster-resampling': 'linear',
            'raster-fade-duration': 0,
          },
        },
        'graticule-lines'
      );

      if (this.map.getLayer('graticule-lines')) {
        this.map.setPaintProperty('graticule-lines', 'line-opacity', 0.16);
      }
    }

    const previousUrl = this.activeChartObjectUrl;
    this.activeChartObjectUrl = imageUrl;
    if (previousUrl && previousUrl !== imageUrl) {
      // Aguarda um frame antes de revogar a URL anterior usada pelo WebGL.
      window.setTimeout(() => URL.revokeObjectURL(previousUrl), 1000);
    }

    if (fitToChart) {
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const [lng, lat] of corners) {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }

      this.map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: 24, duration: 400 }
      );
    }
  }

  /** @param {ChartPalette} palette */
  setPalette(palette) {
    this.palette = palette;
    if (this.isLoaded) {
      this.applyPaletteColors(palette);
    }
  }

  /**
   * @param {OrientationMode} mode
   * @param {number | null | undefined} cogDeg
   */
  setOrientationMode(mode, cogDeg) {
    this.orientationMode = mode;
    if (mode === 'north-up') {
      this.map.easeTo({ bearing: 0, duration: 280 });
      return;
    }

    if (typeof cogDeg === 'number' && Number.isFinite(cogDeg)) {
      this.map.easeTo({ bearing: cogDeg, duration: 280 });
    }
  }

  /** @param {LayerMode} mode */
  setLayerMode(mode) {
    this.layerMode = mode;
    this.layersManager?.setProfileMode(mode);
  }

  /** @param {GpsTelemetry} telemetry */
  updateVesselPosition(telemetry) {
    this.pendingTelemetry = telemetry;
    if (!this.isLoaded) {
      return;
    }

    const source = this.map.getSource('vessel-position');
    if (source && typeof source.setData === 'function') {
      source.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {
              cogDeg: telemetry.cogDeg ?? 0,
              speedKnots: telemetry.speedKnots ?? 0,
            },
            geometry: {
              type: 'Point',
              coordinates: [telemetry.lng, telemetry.lat],
            },
          },
        ],
      });
    }

    if (this.orientationMode === 'course-up' && telemetry.cogDeg !== null) {
      this.map.easeTo({
        bearing: telemetry.cogDeg,
        duration: 250,
      });
    }
  }

  /**
   * @param {number} lng
   * @param {number} lat
   * @param {number=} zoom
   */
  centerOn(lng, lat, zoom) {
    this.map.easeTo({
      center: [lng, lat],
      zoom: zoom ?? Math.max(this.map.getZoom(), 14),
      duration: 350,
    });
  }

  resetToParanoaCenter() {
    this.map.easeTo({
      center: [PARANOA_DEFAULT_CENTER[0], PARANOA_DEFAULT_CENTER[1]],
      zoom: PARANOA_DEFAULT_ZOOM,
      bearing: 0,
      duration: 350,
    });
  }

  destroy() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.activeChartObjectUrl) {
      URL.revokeObjectURL(this.activeChartObjectUrl);
      this.activeChartObjectUrl = null;
    }
    this.map.remove();
  }

  /** @param {ChartPalette} palette */
  applyPaletteColors(palette) {
    if (!this.map.getLayer('background-base')) {
      return;
    }

    const themeMap = {
      DAY: {
        bg: '#0f1d30',
        grid: '#274c77',
        vesselCore: '#facc15',
        vesselHalo: '#38bdf8',
      },
      DSK: {
        bg: '#09111e',
        grid: '#1d3557',
        vesselCore: '#fbbf24',
        vesselHalo: '#0ea5e9',
      },
      NGT: {
        bg: '#080202',
        grid: '#450a0a',
        vesselCore: '#ef4444',
        vesselHalo: '#991b1b',
      },
    };

    const colors = themeMap[palette];
    this.map.setPaintProperty('background-base', 'background-color', colors.bg);
    this.map.setPaintProperty('graticule-lines', 'line-color', colors.grid);
    this.map.setPaintProperty('vessel-marker-core', 'circle-color', colors.vesselCore);
    this.map.setPaintProperty('vessel-accuracy-halo', 'circle-color', colors.vesselHalo);
    this.map.setPaintProperty('vessel-accuracy-halo', 'circle-stroke-color', colors.vesselHalo);
  }
}
