/**
 * Cartão de inspeção por toque (Bottom Sheet) para zonas e POIs do Lago Paranoá.
 *
 * @typedef {import('./layers.js').FeatureProperties} FeatureProperties
 */

export const ALERT_PRIORITY = Object.freeze({
  proibido: 5,
  restrito: 4,
  atencao: 3,
  info: 2,
  navegavel: 1,
});

const ALERT_BADGE_CONFIG = {
  proibido: {
    label: 'PROIBIDO',
    bg: '#dc2626',
    color: '#ffffff',
  },
  restrito: {
    label: 'RESTRITO',
    bg: '#d97706',
    color: '#ffffff',
  },
  atencao: {
    label: 'ATENÇÃO',
    bg: '#0891b2',
    color: '#ffffff',
  },
  info: {
    label: 'INFORMATIVO',
    bg: '#0284c7',
    color: '#ffffff',
  },
  navegavel: {
    label: 'NAVEGÁVEL',
    bg: '#0f766e',
    color: '#ffffff',
  },
};

/**
 * Seleciona a feição prioritária dentre as interceptadas por toque/clique:
 * POIs pontuais > Linhas de pontes > Polígonos ordenados por maior restrição
 * (proibido > restrito > atencao > info > navegavel).
 *
 * @template {{ geometry?: { type?: string }, properties?: { nivel_alerta?: unknown } }} T
 * @param {readonly T[]} features
 * @returns {T | null}
 */
export function selectPriorityFeature(features) {
  if (!features || features.length === 0) {
    return null;
  }

  const geometryRank = (type) => {
    if (type === 'Point') return 3;
    if (type === 'LineString') return 2;
    return 1;
  };

  let best = features[0];
  let bestGeom = geometryRank(best.geometry?.type);
  let bestAlert = ALERT_PRIORITY[String(best.properties?.nivel_alerta ?? '')] ?? 0;

  for (let i = 1; i < features.length; i++) {
    const candidate = features[i];
    const geom = geometryRank(candidate.geometry?.type);
    const alert = ALERT_PRIORITY[String(candidate.properties?.nivel_alerta ?? '')] ?? 0;

    if (geom > bestGeom || (geom === bestGeom && alert > bestAlert)) {
      best = candidate;
      bestGeom = geom;
      bestAlert = alert;
    }
  }

  return best;
}

export class FeatureBottomSheet {
  /** @type {HTMLElement} */
  element;

  /** @type {HTMLSpanElement} */
  badgeEl;

  /** @type {HTMLSpanElement} */
  speedEl;

  /** @type {HTMLHeadingElement} */
  titleEl;

  /** @type {HTMLParagraphElement} */
  rulesEl;

  /** @type {HTMLParagraphElement} */
  detailsEl;

  /** @type {HTMLButtonElement} */
  closeBtn;

  isOpen = false;

  /** @param {HTMLElement} parent */
  constructor(parent) {
    this.element = document.createElement('aside');
    this.element.setAttribute('role', 'region');
    this.element.setAttribute('aria-label', 'Detalhes do local selecionado');
    this.element.className =
      'hud-elevated pointer-events-auto fixed bottom-2 left-2 right-2 z-30 mx-auto hidden max-w-4xl flex-col gap-2.5 rounded-2xl border-2 p-3.5 shadow-2xl sm:bottom-3 sm:left-3 sm:right-3 sm:p-4';

    const headerRow = document.createElement('div');
    headerRow.className = 'flex items-start justify-between gap-2';

    const metaGroup = document.createElement('div');
    metaGroup.className = 'flex min-w-0 flex-1 flex-col gap-1.5';

    const badgesRow = document.createElement('div');
    badgesRow.className = 'flex flex-wrap items-center gap-1.5';

    this.badgeEl = document.createElement('span');
    this.badgeEl.className =
      'inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-black tracking-wider uppercase';

    this.speedEl = document.createElement('span');
    this.speedEl.className =
      'hud-pill tabular-nums hidden items-center rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase';

    badgesRow.append(this.badgeEl, this.speedEl);

    this.titleEl = document.createElement('h3');
    this.titleEl.className = 'text-sm font-black leading-snug sm:text-base';

    metaGroup.append(badgesRow, this.titleEl);

    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.setAttribute('aria-label', 'Fechar detalhes');
    this.closeBtn.className =
      'hud-pill flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border text-sm font-black transition active:scale-95';
    this.closeBtn.textContent = '✕';
    this.closeBtn.addEventListener('click', () => this.hide());

    headerRow.append(metaGroup, this.closeBtn);

    this.rulesEl = document.createElement('p');
    this.rulesEl.className =
      'hud-surface rounded-xl border px-2.5 py-2 text-xs font-bold leading-relaxed sm:text-sm';

    this.detailsEl = document.createElement('p');
    this.detailsEl.className = 'text-xs leading-relaxed opacity-85';

    this.element.append(headerRow, this.rulesEl, this.detailsEl);
    parent.appendChild(this.element);

    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.isOpen) {
        this.hide();
      }
    });
  }

  /** @param {FeatureProperties} props */
  show(props) {
    const alertKey = String(props.nivel_alerta ?? 'info');
    const badge = ALERT_BADGE_CONFIG[alertKey] ?? ALERT_BADGE_CONFIG.info;

    this.badgeEl.textContent = badge.label;
    this.badgeEl.style.backgroundColor = badge.bg;
    this.badgeEl.style.color = badge.color;

    const rawSpeed = props.vel_max_nos;
    const speedVal =
      typeof rawSpeed === 'number'
        ? rawSpeed
        : typeof rawSpeed === 'string' && rawSpeed !== '' && rawSpeed !== 'null'
          ? Number(rawSpeed)
          : null;

    if (speedVal !== null && Number.isFinite(speedVal)) {
      this.speedEl.textContent =
        speedVal === 0 ? 'VEL. MÁX: 0 NÓS (PROIBIDO)' : `VEL. MÁX: ${speedVal} NÓS`;
      this.speedEl.classList.remove('hidden');
      this.speedEl.classList.add('inline-flex');
    } else {
      this.speedEl.classList.add('hidden');
      this.speedEl.classList.remove('inline-flex');
    }

    this.titleEl.textContent = String(props.nome ?? 'Local no Lago Paranoá');
    this.rulesEl.textContent = String(props.regras ?? 'Sem restrições adicionais informadas.');
    this.detailsEl.textContent = String(props.detalhes ?? '');

    this.element.classList.remove('hidden');
    this.element.classList.add('flex');
    this.isOpen = true;
  }

  hide() {
    this.element.classList.add('hidden');
    this.element.classList.remove('flex');
    this.isOpen = false;
  }
}
