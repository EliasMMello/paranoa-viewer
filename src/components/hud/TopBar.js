import { createUploadIcon } from './icons.js';

export class TopBar {
  /** @type {HTMLElement} */
  element;

  /** @type {HTMLSpanElement} */
  statusDot;

  /** @type {HTMLSpanElement} */
  statusText;

  /** @type {HTMLButtonElement} */
  importButton;

  /** @type {HTMLInputElement} */
  fileInput;

  /**
   * @param {{ onImportChartFile: (file: File) => void }} options
   */
  constructor(options) {
    this.element = document.createElement('header');
    this.element.className =
      'hud-surface pointer-events-auto fixed top-2 left-2 right-2 z-20 mx-auto flex max-w-4xl items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 shadow-lg sm:top-3 sm:left-3 sm:right-3';

    const statusWrapper = document.createElement('div');
    statusWrapper.className = 'flex min-w-0 items-center gap-2';

    this.statusDot = document.createElement('span');
    this.statusDot.className = 'h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'flex min-w-0 flex-col leading-tight';

    const brandLine = document.createElement('span');
    brandLine.className = 'text-[10px] font-bold tracking-wider uppercase opacity-75';
    brandLine.textContent = 'Lago Paranoá • Carta 2792';

    this.statusText = document.createElement('span');
    this.statusText.className = 'truncate text-xs font-bold sm:text-sm';
    this.statusText.textContent = 'Aguardando Carta 2792 • GPS Inativo';

    titleGroup.append(brandLine, this.statusText);
    statusWrapper.append(this.statusDot, titleGroup);

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.zip,.kap';
    this.fileInput.className = 'hidden';
    this.fileInput.setAttribute(
      'aria-label',
      'Selecionar arquivo .ZIP ou .KAP da Carta 2792'
    );

    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (file) {
        options.onImportChartFile(file);
        this.fileInput.value = '';
      }
    });

    this.importButton = document.createElement('button');
    this.importButton.type = 'button';
    this.importButton.className =
      'hud-pill flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition active:scale-95';
    this.importButton.innerHTML = `${createUploadIcon()}<span class="hidden sm:inline">Importar Carta (.ZIP / .KAP)</span><span class="sm:hidden">Importar .KAP</span>`;
    this.importButton.title = 'Importar Carta Náutica 2792 (.ZIP ou .KAP)';
    this.importButton.addEventListener('click', () => {
      this.fileInput.click();
    });

    this.element.append(statusWrapper, this.importButton, this.fileInput);
  }

  /**
   * @param {string} message
   * @param {'ready' | 'warn' | 'error'} [level]
   */
  setStatus(message, level = 'warn') {
    this.statusText.textContent = message;
    if (level === 'ready') {
      this.statusDot.style.backgroundColor = 'var(--hud-ok)';
    } else if (level === 'error') {
      this.statusDot.style.backgroundColor = 'var(--hud-danger)';
    } else {
      this.statusDot.style.backgroundColor = 'var(--hud-warn)';
    }
  }
}
