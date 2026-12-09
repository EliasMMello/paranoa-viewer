import { FeatureBottomSheet } from '../js/ui.js';
import { BottomHud, DisclaimerModal, TopBar } from './components/hud/index.js';
import { ParanoaMap } from './components/map/index.js';
import { ChartParserService, PALETTE_ORDER } from './core/chart-parser/index.js';
import { GeofencingEngine } from './core/geofencing/index.js';
import { GpsService } from './core/gps/index.js';

/**
 * @typedef {import('./core/chart-parser/index.js').ChartPalette} ChartPalette
 * @typedef {import('./core/chart-parser/index.js').DecodedBsbChart} DecodedBsbChart
 * @typedef {import('./core/geofencing/GeofencingEngine.js').LayerMode} LayerMode
 * @typedef {import('./components/map/ParanoaMap.js').OrientationMode} OrientationMode
 * @typedef {import('./core/gps/GpsService.js').GpsState} GpsState
 */

/** @type {readonly LayerMode[]} */
const LAYER_ORDER = ['navigation', 'leisure', 'fishing'];

function bootstrap() {
  const appRoot = document.getElementById('app');
  if (!appRoot) {
    throw new Error('Elemento raiz #app não encontrado.');
  }

  const mapContainer = document.createElement('div');
  mapContainer.className = 'paranoa-map-container';
  appRoot.appendChild(mapContainer);

  /** @type {ChartPalette} */
  let currentPalette = 'DAY';
  /** @type {LayerMode} */
  let currentLayerMode = 'navigation';
  /** @type {OrientationMode} */
  let currentOrientation = 'north-up';
  let followVessel = false;
  let chartLabel = 'Aguardando Carta 2792';
  let chartReady = false;
  /** @type {DecodedBsbChart | null} */
  let activeChart = null;
  /** @type {GpsState} */
  let lastGpsState = { status: 'inactive', telemetry: null };

  const chartParser = new ChartParserService();
  const gpsService = new GpsService();
  const geofencing = new GeofencingEngine();

  const updateTopBarStatus = () => {
    const gpsLabels = {
      inactive: 'GPS Inativo',
      searching: 'Buscando GPS...',
      active: `GPS Ativo (±${Math.round(lastGpsState.telemetry?.accuracyM ?? 0)}m)`,
      denied: 'GPS Negado',
      unavailable: 'GPS Indisponível',
      error: 'Erro de GPS',
    };

    const level =
      lastGpsState.status === 'denied' || lastGpsState.status === 'error'
        ? 'error'
        : chartReady || lastGpsState.status === 'active'
          ? 'ready'
          : 'warn';

    topBar.setStatus(`${chartLabel} • ${gpsLabels[lastGpsState.status]}`, level);
  };

  /**
   * @param {DecodedBsbChart} decoded
   * @param {boolean} fitToChart
   */
  const renderChartToMap = async (decoded, fitToChart) => {
    const imageUrl = await chartParser.renderChartImageUrl(decoded, currentPalette);
    map.setChartOverlay(imageUrl, decoded.corners, fitToChart);
  };

  const bottomSheet = new FeatureBottomSheet(appRoot);

  const map = new ParanoaMap({
    container: mapContainer,
    initialLayerMode: currentLayerMode,
    onFeatureSelect: (props) => {
      bottomSheet.show(props);
    },
    onDataLoaded: (datasets) => {
      if (datasets.zonas) {
        geofencing.setZones(datasets.zonas);
      }
      if (datasets.pontes) {
        geofencing.setHazards(datasets.pontes);
      }
      if (lastGpsState.telemetry) {
        const evalResult = geofencing.evaluate(
          lastGpsState.telemetry.lng,
          lastGpsState.telemetry.lat
        );
        bottomHud.updateZoneStatus(evalResult.activeZoneName);
      }
    },
    onUserInteraction: () => {
      if (followVessel) {
        followVessel = false;
        bottomHud.setGpsFollowActive(false);
      }
    },
  });

  const topBar = new TopBar({
    onImportChartFile: async (file) => {
      topBar.setStatus(`Decodificando ${file.name}...`, 'warn');
      try {
        const decoded = await chartParser.importFile(file);
        activeChart = decoded;
        chartReady = true;
        chartLabel = `Carta ${decoded.metadata.chartNumber} (${decoded.metadata.fileName})`;
        await renderChartToMap(decoded, true);
        updateTopBarStatus();
      } catch (err) {
        chartReady = false;
        const message =
          err instanceof Error ? err.message : 'Falha ao importar arquivo da carta.';
        topBar.setStatus(message, 'error');
      }
    },
  });

  const bottomHud = new BottomHud({
    initialPalette: currentPalette,
    initialLayerMode: currentLayerMode,
    initialOrientation: currentOrientation,
    onCyclePalette: async () => {
      const nextIndex = (PALETTE_ORDER.indexOf(currentPalette) + 1) % PALETTE_ORDER.length;
      currentPalette = PALETTE_ORDER[nextIndex] ?? 'DAY';
      document.documentElement.dataset.palette = currentPalette;
      map.setPalette(currentPalette);
      bottomHud.setPalette(currentPalette);

      if (activeChart) {
        try {
          await renderChartToMap(activeChart, false);
        } catch (err) {
          console.error('Erro ao atualizar paleta da carta:', err);
        }
      }
    },
    onCycleLayerMode: () => {
      const nextIndex = (LAYER_ORDER.indexOf(currentLayerMode) + 1) % LAYER_ORDER.length;
      currentLayerMode = LAYER_ORDER[nextIndex] ?? 'navigation';
      map.setLayerMode(currentLayerMode);
      bottomHud.setLayerMode(currentLayerMode);
      bottomSheet.hide();
    },
    onToggleOrientation: () => {
      currentOrientation =
        currentOrientation === 'north-up' ? 'course-up' : 'north-up';
      map.setOrientationMode(
        currentOrientation,
        lastGpsState.telemetry?.cogDeg ?? null
      );
      bottomHud.setOrientationMode(currentOrientation);
    },
    onCenterGps: () => {
      followVessel = true;
      bottomHud.setGpsFollowActive(true);

      if (
        lastGpsState.status === 'inactive' ||
        lastGpsState.status === 'denied' ||
        lastGpsState.status === 'error'
      ) {
        gpsService.start();
      }

      if (lastGpsState.telemetry) {
        map.centerOn(lastGpsState.telemetry.lng, lastGpsState.telemetry.lat);
      }
    },
  });

  appRoot.append(topBar.element, bottomHud.element);

  const disclaimerModal = new DisclaimerModal();
  disclaimerModal.mountIfNeeded(appRoot);

  gpsService.subscribe((gpsState) => {
    lastGpsState = gpsState;
    updateTopBarStatus();

    if (!gpsState.telemetry) {
      bottomHud.updateTelemetry(null, null);
      bottomHud.updateZoneStatus(
        gpsState.status === 'searching' ? 'Buscando sinal GPS' : 'Aguardando GPS'
      );
      return;
    }

    const { lng, lat, speedKnots, cogDeg } = gpsState.telemetry;
    bottomHud.updateTelemetry(speedKnots, cogDeg);
    map.updateVesselPosition(gpsState.telemetry);

    const evaluation = geofencing.evaluate(lng, lat);
    bottomHud.updateZoneStatus(evaluation.activeZoneName);

    if (followVessel) {
      map.centerOn(lng, lat);
    }
  });

  void chartParser
    .loadSavedChart()
    .then(async (saved) => {
      if (!saved) {
        return;
      }
      activeChart = saved;
      chartReady = true;
      chartLabel = `Carta ${saved.metadata.chartNumber} (${saved.metadata.fileName})`;
      await renderChartToMap(saved, true);
      updateTopBarStatus();
    })
    .catch((err) => {
      console.error('Erro ao recarregar carta salva do IndexedDB:', err);
      topBar.setStatus('Carta salva inválida — importe novamente (.ZIP/.KAP)', 'error');
    });

  updateTopBarStatus();
}

bootstrap();
