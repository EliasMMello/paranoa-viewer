import {
  createCompassIcon,
  createLayersIcon,
  createLocateIcon,
  createPaletteIcon,
} from './icons.js';

/**
 * @typedef {import('../../core/chart-parser/index.js').ChartPalette} ChartPalette
 * @typedef {import('../../core/geofencing/GeofencingEngine.js').LayerMode} LayerMode
 * @typedef {import('../map/ParanoaMap.js').OrientationMode} OrientationMode
 */

const LAYER_LABELS = {
  navigation: 'Navegação',
  leisure: 'Passeio',
  fishing: 'Pesca',
};

export class BottomHud {
  /** @type {HTMLElement} */
  element;

  /** @type {HTMLSpanElement} */
  speedValueEl;

  /** @type {HTMLSpanElement} */
  cogValueEl;

  /** @type {HTMLSpanElement} */
  zoneValueEl;

  /** @type {HTMLButtonElement} */
  paletteBtn;

  /** @type {HTMLSpanElement} */
  paletteLabelEl;

  /** @type {HTMLButtonElement} */
  layerBtn;

  /** @type {HTMLSpanElement} */
  layerLabelEl;

  /** @type {HTMLButtonElement} */
  orientationBtn;

  /** @type {HTMLSpanElement} */
  orientationLabelEl;

  /** @type {HTMLButtonElement} */
  gpsCenterBtn;

  /** @type {HTMLSpanElement} */
  gpsCenterLabelEl;

  /**
   * @param {{
   *   initialPalette: ChartPalette;
   *   initialLayerMode: LayerMode;
   *   initialOrientation: OrientationMode;
   *   onCyclePalette: () => void;
   *   onCycleLayerMode: () => void;
   *   onToggleOrientation: () => void;
   *   onCenterGps: () => void;
   * }} options
   */
  constructor(options) {
    this.element = document.createElement('section');
    this.element.setAttribute('aria-label', 'Painel de Navegação');
    this.element.className =
      'hud-surface pointer-events-auto fixed bottom-2 left-2 right-2 z-20 mx-auto flex max-w-4xl flex-col gap-2 rounded-2xl border-2 p-2.5 shadow-xl sm:bottom-3 sm:left-3 sm:right-3 sm:p-3';

    const metricsGrid = document.createElement('div');
    metricsGrid.className = 'grid grid-cols-3 gap-2';

    const speedCard = this.createMetricCard('VELOCIDADE', '--.-', 'NÓS');
    this.speedValueEl = speedCard.valueEl;

    const cogCard = this.createMetricCard('RUMO (COG)', '---°', 'VERD.');
    this.cogValueEl = cogCard.valueEl;

    const zoneCard = this.createMetricCard('STATUS DA ZONA', 'Aguardando GPS', 'DEC. 39.555');
    this.zoneValueEl = zoneCard.valueEl;
    this.zoneValueEl.className =
      'line-clamp-2 text-xs font-extrabold leading-tight sm:text-sm';

    metricsGrid.append(speedCard.container, cogCard.container, zoneCard.container);

    const controlsGrid = document.createElement('div');
    controlsGrid.className = 'grid grid-cols-4 gap-1.5 sm:gap-2';

    const paletteCtrl = this.createActionButton(
      createPaletteIcon(),
      `Paleta: ${options.initialPalette}`,
      options.onCyclePalette
    );
    this.paletteBtn = paletteCtrl.button;
    this.paletteLabelEl = paletteCtrl.label;

    const layerCtrl = this.createActionButton(
      createLayersIcon(),
      LAYER_LABELS[options.initialLayerMode],
      options.onCycleLayerMode
    );
    this.layerBtn = layerCtrl.button;
    this.layerLabelEl = layerCtrl.label;

    const orientCtrl = this.createActionButton(
      createCompassIcon(),
      options.initialOrientation === 'north-up' ? 'Norte' : 'Proa',
      options.onToggleOrientation
    );
    this.orientationBtn = orientCtrl.button;
    this.orientationLabelEl = orientCtrl.label;

    const gpsCtrl = this.createActionButton(
      createLocateIcon(),
      'Centralizar GPS',
      options.onCenterGps
    );
    this.gpsCenterBtn = gpsCtrl.button;
    this.gpsCenterLabelEl = gpsCtrl.label;

    controlsGrid.append(
      this.paletteBtn,
      this.layerBtn,
      this.orientationBtn,
      this.gpsCenterBtn
    );

    this.element.append(metricsGrid, controlsGrid);
  }

  /**
   * @param {number | null} speedKnots
   * @param {number | null} cogDeg
   */
  updateTelemetry(speedKnots, cogDeg) {
    this.speedValueEl.textContent =
      speedKnots !== null ? speedKnots.toFixed(1) : '--.-';

    this.cogValueEl.textContent =
      cogDeg !== null ? `${Math.round(cogDeg).toString().padStart(3, '0')}°` : '---°';
  }

  /** @param {string} zoneText */
  updateZoneStatus(zoneText) {
    this.zoneValueEl.textContent = zoneText;
  }

  /** @param {ChartPalette} palette */
  setPalette(palette) {
    this.paletteLabelEl.textContent = palette;
  }

  /** @param {LayerMode} mode */
  setLayerMode(mode) {
    this.layerLabelEl.textContent = LAYER_LABELS[mode];
  }

  /** @param {OrientationMode} mode */
  setOrientationMode(mode) {
    const isCourseUp = mode === 'course-up';
    this.orientationLabelEl.textContent = isCourseUp ? 'Proa' : 'Norte';
    this.orientationBtn.className = this.getButtonClass(isCourseUp);
  }

  /** @param {boolean} active */
  setGpsFollowActive(active) {
    this.gpsCenterLabelEl.textContent = active ? 'GPS Fixo' : 'Centralizar';
    this.gpsCenterBtn.className = this.getButtonClass(active);
  }

  /**
   * @param {string} label
   * @param {string} initialValue
   * @param {string} unit
   */
  createMetricCard(label, initialValue, unit) {
    const container = document.createElement('div');
    container.className =
      'hud-elevated flex min-h-[62px] flex-col justify-between rounded-xl border px-2.5 py-1.5';

    const topRow = document.createElement('div');
    topRow.className = 'flex items-center justify-between gap-1';

    const labelEl = document.createElement('span');
    labelEl.className = 'text-[10px] font-bold tracking-wider uppercase opacity-75';
    labelEl.textContent = label;

    const unitEl = document.createElement('span');
    unitEl.className = 'text-[9px] font-bold uppercase opacity-65';
    unitEl.textContent = unit;

    topRow.append(labelEl, unitEl);

    const valueEl = document.createElement('span');
    valueEl.className =
      'tabular-nums text-xl font-black tracking-tight leading-none sm:text-2xl';
    valueEl.textContent = initialValue;

    container.append(topRow, valueEl);
    return { container, valueEl };
  }

  /**
   * @param {string} iconSvg
   * @param {string} labelText
   * @param {() => void} onClick
   */
  createActionButton(iconSvg, labelText, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = this.getButtonClass(false);

    const iconWrap = document.createElement('span');
    iconWrap.className = 'shrink-0';
    iconWrap.innerHTML = iconSvg;

    const label = document.createElement('span');
    label.className = 'truncate text-[11px] font-extrabold sm:text-xs';
    label.textContent = labelText;

    button.append(iconWrap, label);
    button.addEventListener('click', onClick);
    return { button, label };
  }

  /** @param {boolean} active */
  getButtonClass(active) {
    const stateClass = active ? 'hud-pill-active' : 'hud-pill';
    return `${stateClass} flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 transition active:scale-95`;
  }
}
