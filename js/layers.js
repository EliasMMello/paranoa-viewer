/**
 * Motor de camadas GeoJSON, clusterização de POIs e Modos de Perfil (Navegação, Passeio, Pesca)
 * para o MapLibre GL JS no Lago Paranoá.
 *
 * @typedef {'navigation' | 'leisure' | 'fishing'} ProfileMode
 * @typedef {Object} FeatureProperties
 * @property {string} id
 * @property {string} nome
 * @property {string} camada
 * @property {'proibido' | 'restrito' | 'atencao' | 'info'} nivel_alerta
 * @property {number | null} vel_max_nos
 * @property {string} regras
 * @property {string} detalhes
 * @property {string=} zona_codigo
 * @property {boolean=} pesca_proibida
 */

const SOURCE_IDS = {
  zonas: 'paranoa-zonas-decreto',
  pontes: 'paranoa-pontes-perigos',
  apoio: 'paranoa-apoio-nautico',
  lazer: 'paranoa-lazer-comercio',
  pesca: 'paranoa-pesca-esportes',
};

const DATA_URLS = {
  zonas: './data/zonas_decreto.geojson',
  pontes: './data/pontes_perigos.geojson',
  apoio: './data/apoio_nautico.geojson',
  lazer: './data/lazer_comercio.geojson',
  pesca: './data/pesca_esportes.geojson',
};

const CLUSTER_COLORS = {
  apoio: '#0284c7',
  lazer: '#0d9488',
  pesca: '#7c3aed',
};

/** @type {Record<string, readonly string[]>} */
const PROFILE_LAYER_GROUPS = {
  navigation: ['zonas', 'pontes'],
  leisure: ['zonas', 'apoio', 'lazer'],
  fishing: ['zonas', 'pesca'],
};

export class ParanoaLayersManager {
  /** @type {import('maplibre-gl').Map} */
  map;

  /** @type {(props: FeatureProperties) => void} */
  onFeatureSelect;

  /** @type {(datasets: Record<string, GeoJSON.FeatureCollection>) => void} */
  onDataLoaded;

  /** @type {ProfileMode} */
  activeProfile = 'navigation';

  /** @type {Record<string, string[]>} */
  layerIdsByGroup = {
    zonas: [],
    pontes: [],
    apoio: [],
    lazer: [],
    pesca: [],
  };

  /** @type {string[]} */
  clickableLayerIds = [];

  /** @type {string[]} */
  clusterLayerIds = [];

  isReady = false;

  /**
   * @param {{
   *   map: import('maplibre-gl').Map;
   *   initialProfile?: ProfileMode;
   *   onFeatureSelect?: (props: FeatureProperties) => void;
   *   onDataLoaded?: (datasets: Record<string, GeoJSON.FeatureCollection>) => void;
   * }} options
   */
  constructor(options) {
    this.map = options.map;
    this.activeProfile = options.initialProfile ?? 'navigation';
    this.onFeatureSelect = options.onFeatureSelect ?? (() => {});
    this.onDataLoaded = options.onDataLoaded ?? (() => {});
  }

  /**
   * Carrega os 5 GeoJSONs em paralelo a partir de ./data/ e monta as camadas no MapLibre.
   * Deve ser chamado após `map.on('load')`.
   * @returns {Promise<Record<string, GeoJSON.FeatureCollection>>}
   */
  async loadAndMountAll() {
    const entries = await Promise.all(
      Object.entries(DATA_URLS).map(async ([key, url]) => {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`Falha ao carregar ${url} (HTTP ${response.status})`);
        }
        const geojson = /** @type {GeoJSON.FeatureCollection} */ (await response.json());
        return [key, geojson];
      })
    );

    /** @type {Record<string, GeoJSON.FeatureCollection>} */
    const datasets = Object.fromEntries(entries);
    const beforeId = this.map.getLayer('vessel-accuracy-halo')
      ? 'vessel-accuracy-halo'
      : undefined;

    this.mountZonasLayers(datasets.zonas, beforeId);
    this.mountPontesPerigosLayers(datasets.pontes, beforeId);
    this.mountClusteredPoiLayers('apoio', SOURCE_IDS.apoio, datasets.apoio, CLUSTER_COLORS.apoio, beforeId);
    this.mountClusteredPoiLayers('lazer', SOURCE_IDS.lazer, datasets.lazer, CLUSTER_COLORS.lazer, beforeId);
    this.mountClusteredPoiLayers('pesca', SOURCE_IDS.pesca, datasets.pesca, CLUSTER_COLORS.pesca, beforeId);

    this.bindInteractions();
    this.isReady = true;
    this.setProfileMode(this.activeProfile);
    this.onDataLoaded(datasets);
    return datasets;
  }

  /**
   * Alterna entre os perfis 'navigation' | 'leisure' | 'fishing'.
   * @param {ProfileMode} profile
   */
  setProfileMode(profile) {
    this.activeProfile = profile;
    if (!this.isReady) {
      return;
    }

    const activeGroups = new Set(PROFILE_LAYER_GROUPS[profile] ?? PROFILE_LAYER_GROUPS.navigation);

    for (const [group, layerIds] of Object.entries(this.layerIdsByGroup)) {
      const visibility = activeGroups.has(group) ? 'visible' : 'none';
      for (const layerId of layerIds) {
        if (this.map.getLayer(layerId)) {
          this.map.setLayoutProperty(layerId, 'visibility', visibility);
        }
      }
    }

    this.applyFishingEmphasis(profile === 'fishing');
  }

  /**
   * Destaca visualmente as áreas onde a pesca é proibida quando no Modo Pesca.
   * @param {boolean} isFishingMode
   */
  applyFishingEmphasis(isFishingMode) {
    const fillLayerId = 'zonas-decreto-fill';
    const lineLayerId = 'zonas-decreto-outline';
    if (!this.map.getLayer(fillLayerId) || !this.map.getLayer(lineLayerId)) {
      return;
    }

    if (isFishingMode) {
      this.map.setPaintProperty(fillLayerId, 'fill-opacity', [
        'case',
        ['==', ['get', 'zona_codigo'], 'ZONA_III'],
        0,
        ['==', ['get', 'pesca_proibida'], true],
        0.48,
        0.12,
      ]);
      this.map.setPaintProperty(lineLayerId, 'line-width', [
        'case',
        ['==', ['get', 'pesca_proibida'], true],
        2.8,
        1.2,
      ]);
      return;
    }

    this.map.setPaintProperty(fillLayerId, 'fill-opacity', [
      'case',
      ['==', ['get', 'zona_codigo'], 'ZONA_III'],
      0,
      [
        'match',
        ['get', 'nivel_alerta'],
        'proibido',
        0.35,
        'restrito',
        0.25,
        'atencao',
        0.22,
        0.08,
      ],
    ]);
    this.map.setPaintProperty(lineLayerId, 'line-width', 2);
  }

  /**
   * @param {GeoJSON.FeatureCollection} data
   * @param {string | undefined} beforeId
   */
  mountZonasLayers(data, beforeId) {
    this.map.addSource(SOURCE_IDS.zonas, {
      type: 'geojson',
      data,
    });

    const fillId = 'zonas-decreto-fill';
    const outlineId = 'zonas-decreto-outline';
    const dashedOutlineId = 'zonas-decreto-dashed';

    this.map.addLayer(
      {
        id: fillId,
        type: 'fill',
        source: SOURCE_IDS.zonas,
        paint: {
          'fill-color': [
            'match',
            ['get', 'nivel_alerta'],
            'proibido',
            '#ef4444',
            'restrito',
            '#f59e0b',
            'atencao',
            '#06b6d4',
            '#38bdf8',
          ],
          'fill-opacity': [
            'case',
            ['==', ['get', 'zona_codigo'], 'ZONA_III'],
            0,
            [
              'match',
              ['get', 'nivel_alerta'],
              'proibido',
              0.35,
              'restrito',
              0.25,
              'atencao',
              0.22,
              0.08,
            ],
          ],
        },
      },
      beforeId
    );

    // Bordas sólidas (proibido, restrito, info)
    this.map.addLayer(
      {
        id: outlineId,
        type: 'line',
        source: SOURCE_IDS.zonas,
        filter: ['!=', ['get', 'nivel_alerta'], 'atencao'],
        paint: {
          'line-color': [
            'match',
            ['get', 'nivel_alerta'],
            'proibido',
            '#dc2626',
            'restrito',
            '#d97706',
            '#0284c7',
          ],
          'line-width': [
            'case',
            ['==', ['get', 'zona_codigo'], 'ZONA_III'],
            1,
            2,
          ],
          'line-opacity': [
            'case',
            ['==', ['get', 'zona_codigo'], 'ZONA_III'],
            0.35,
            0.9,
          ],
        },
      },
      beforeId
    );

    // Borda tracejada (#0891b2) para nivel_alerta: "atencao"
    this.map.addLayer(
      {
        id: dashedOutlineId,
        type: 'line',
        source: SOURCE_IDS.zonas,
        filter: ['==', ['get', 'nivel_alerta'], 'atencao'],
        paint: {
          'line-color': '#0891b2',
          'line-width': 2,
          'line-dasharray': [3, 2],
          'line-opacity': 0.95,
        },
      },
      beforeId
    );

    this.layerIdsByGroup.zonas.push(fillId, outlineId, dashedOutlineId);
    this.clickableLayerIds.push(fillId);
  }

  /**
   * @param {GeoJSON.FeatureCollection} data
   * @param {string | undefined} beforeId
   */
  mountPontesPerigosLayers(data, beforeId) {
    this.map.addSource(SOURCE_IDS.pontes, {
      type: 'geojson',
      data,
    });

    const polyFillId = 'pontes-perigos-poly-fill';
    const polyLineId = 'pontes-perigos-poly-line';
    const bridgeLineId = 'pontes-perigos-bridge-line';
    const pointId = 'pontes-perigos-point';
    const labelId = 'pontes-perigos-label';

    this.map.addLayer(
      {
        id: polyFillId,
        type: 'fill',
        source: SOURCE_IDS.pontes,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: {
          'fill-color': '#f59e0b',
          'fill-opacity': 0.25,
        },
      },
      beforeId
    );

    this.map.addLayer(
      {
        id: polyLineId,
        type: 'line',
        source: SOURCE_IDS.pontes,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: {
          'line-color': '#d97706',
          'line-width': 2,
        },
      },
      beforeId
    );

    this.map.addLayer(
      {
        id: bridgeLineId,
        type: 'line',
        source: SOURCE_IDS.pontes,
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: {
          'line-color': '#0891b2',
          'line-width': 4,
          'line-dasharray': [2, 1.5],
        },
      },
      beforeId
    );

    this.map.addLayer(
      {
        id: pointId,
        type: 'circle',
        source: SOURCE_IDS.pontes,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 8,
          'circle-color': [
            'match',
            ['get', 'nivel_alerta'],
            'proibido',
            '#ef4444',
            'restrito',
            '#f59e0b',
            'atencao',
            '#06b6d4',
            '#0284c7',
          ],
          'circle-stroke-width': 2.2,
          'circle-stroke-color': '#ffffff',
        },
      },
      beforeId
    );

    this.map.addLayer(
      {
        id: labelId,
        type: 'symbol',
        source: SOURCE_IDS.pontes,
        filter: ['==', ['geometry-type'], 'Point'],
        minzoom: 12.2,
        layout: {
          'text-field': ['get', 'nome'],
          'text-size': 11,
          'text-offset': [0, 1.3],
          'text-anchor': 'top',
          'text-max-width': 12,
        },
        paint: {
          'text-color': '#f8fafc',
          'text-halo-color': '#020617',
          'text-halo-width': 1.8,
        },
      },
      beforeId
    );

    this.layerIdsByGroup.pontes.push(
      polyFillId,
      polyLineId,
      bridgeLineId,
      pointId,
      labelId
    );
    this.clickableLayerIds.push(pointId, bridgeLineId, polyFillId);
  }

  /**
   * @param {'apoio' | 'lazer' | 'pesca'} groupKey
   * @param {string} sourceId
   * @param {GeoJSON.FeatureCollection} data
   * @param {string} baseColor
   * @param {string | undefined} beforeId
   */
  mountClusteredPoiLayers(groupKey, sourceId, data, baseColor, beforeId) {
    this.map.addSource(sourceId, {
      type: 'geojson',
      data,
      cluster: true,
      clusterMaxZoom: 14,
      clusterRadius: 45,
    });

    const clusterCircleId = `${groupKey}-clusters`;
    const clusterCountId = `${groupKey}-cluster-count`;
    const unclusteredPointId = `${groupKey}-points`;
    const unclusteredLabelId = `${groupKey}-labels`;

    this.map.addLayer(
      {
        id: clusterCircleId,
        type: 'circle',
        source: sourceId,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': baseColor,
          'circle-radius': ['step', ['get', 'point_count'], 16, 5, 20, 10, 24],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      },
      beforeId
    );

    this.map.addLayer(
      {
        id: clusterCountId,
        type: 'symbol',
        source: sourceId,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-size': 12,
        },
        paint: {
          'text-color': '#ffffff',
        },
      },
      beforeId
    );

    this.map.addLayer(
      {
        id: unclusteredPointId,
        type: 'circle',
        source: sourceId,
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-radius': 8,
          'circle-color': [
            'match',
            ['get', 'nivel_alerta'],
            'proibido',
            '#ef4444',
            'restrito',
            '#f59e0b',
            'atencao',
            '#06b6d4',
            baseColor,
          ],
          'circle-stroke-width': 2.2,
          'circle-stroke-color': '#ffffff',
        },
      },
      beforeId
    );

    this.map.addLayer(
      {
        id: unclusteredLabelId,
        type: 'symbol',
        source: sourceId,
        filter: ['!', ['has', 'point_count']],
        minzoom: 12.8,
        layout: {
          'text-field': ['get', 'nome'],
          'text-size': 11,
          'text-offset': [0, 1.3],
          'text-anchor': 'top',
          'text-max-width': 12,
        },
        paint: {
          'text-color': '#f8fafc',
          'text-halo-color': '#020617',
          'text-halo-width': 1.8,
        },
      },
      beforeId
    );

    this.layerIdsByGroup[groupKey].push(
      clusterCircleId,
      clusterCountId,
      unclusteredPointId,
      unclusteredLabelId
    );
    this.clusterLayerIds.push(clusterCircleId);
    this.clickableLayerIds.push(unclusteredPointId);
  }

  bindInteractions() {
    // Expande clusters ao clicar/tocar
    for (const clusterLayerId of this.clusterLayerIds) {
      this.map.on('click', clusterLayerId, (event) => {
        const feature = event.features?.[0];
        if (!feature || !feature.properties) return;

        const clusterId = feature.properties.cluster_id;
        const sourceId = feature.source;
        const source = this.map.getSource(sourceId);
        if (
          !source ||
          typeof source.getClusterExpansionZoom !== 'function' ||
          feature.geometry?.type !== 'Point'
        ) {
          return;
        }

        const coords = feature.geometry.coordinates;
        source.getClusterExpansionZoom(clusterId).then((zoom) => {
          this.map.easeTo({
            center: [coords[0], coords[1]],
            zoom,
            duration: 300,
          });
        }).catch(() => {});
      });
    }

    // Seleção única priorizada (POIs > Pontes/Perigos > Zonas específicas > Zona III)
    this.map.on('click', (event) => {
      const visibleClusters = this.clusterLayerIds.filter((id) => this.isLayerVisible(id));
      if (visibleClusters.length > 0) {
        const hitClusters = this.map.queryRenderedFeatures(event.point, {
          layers: visibleClusters,
        });
        if (hitClusters.length > 0) {
          return;
        }
      }

      const visibleTargets = this.clickableLayerIds.filter((id) => this.isLayerVisible(id));
      if (visibleTargets.length === 0) {
        return;
      }

      const hits = this.map.queryRenderedFeatures(event.point, {
        layers: visibleTargets,
      });

      if (hits.length === 0) {
        return;
      }

      // Prioriza pontos/linhas e zonas restritivas acima da Zona III genérica
      const prioritized =
        hits.find((f) => f.geometry?.type === 'Point') ??
        hits.find((f) => f.geometry?.type === 'LineString') ??
        hits.find((f) => f.properties?.zona_codigo !== 'ZONA_III') ??
        hits[0];

      if (prioritized?.properties) {
        this.onFeatureSelect(/** @type {FeatureProperties} */ (prioritized.properties));
      }
    });

    this.map.on('mousemove', (event) => {
      const visibleAll = [
        ...this.clusterLayerIds,
        ...this.clickableLayerIds,
      ].filter((id) => this.isLayerVisible(id));

      if (visibleAll.length === 0) {
        this.map.getCanvas().style.cursor = '';
        return;
      }

      const hits = this.map.queryRenderedFeatures(event.point, { layers: visibleAll });
      this.map.getCanvas().style.cursor = hits.length > 0 ? 'pointer' : '';
    });
  }

  /** @param {string} layerId */
  isLayerVisible(layerId) {
    if (!this.map.getLayer(layerId)) return false;
    return this.map.getLayoutProperty(layerId, 'visibility') !== 'none';
  }
}
