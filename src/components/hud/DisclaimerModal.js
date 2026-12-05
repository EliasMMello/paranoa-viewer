import { createAlertIcon } from './icons.js';

const DISCLAIMER_STORAGE_KEY = 'paranoa_viewer_disclaimer_accepted_v1';

export class DisclaimerModal {
  /** @type {HTMLDivElement | null} */
  overlay = null;

  shouldShow() {
    try {
      return window.localStorage.getItem(DISCLAIMER_STORAGE_KEY) !== 'true';
    } catch {
      return true;
    }
  }

  /** @param {HTMLElement} parent */
  mountIfNeeded(parent) {
    if (!this.shouldShow() || this.overlay) {
      return;
    }

    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'disclaimer-title');
    overlay.className =
      'fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm';

    const card = document.createElement('div');
    card.className =
      'hud-elevated flex max-w-lg flex-col gap-4 rounded-2xl border-2 p-5 shadow-2xl';

    const header = document.createElement('div');
    header.className = 'flex items-center gap-2.5 text-amber-500';
    header.innerHTML = createAlertIcon();

    const title = document.createElement('h2');
    title.id = 'disclaimer-title';
    title.className = 'text-base font-black tracking-tight uppercase sm:text-lg';
    title.style.color = 'var(--hud-text)';
    title.textContent = 'Aviso Náutico Importante';

    header.appendChild(title);

    const body = document.createElement('div');
    body.className = 'space-y-2.5 text-sm leading-relaxed';

    const p1 = document.createElement('p');
    p1.textContent =
      'O Paranoá Viewer tem caráter estritamente informativo e recreativo para auxílio à consciência situacional no Lago Paranoá.';

    const p2 = document.createElement('p');
    p2.className = 'font-semibold';
    p2.textContent =
      'Este aplicativo NÃO substitui as cartas náuticas oficiais atualizadas da Diretoria de Hidrografia e Navegação (DHN / Marinha do Brasil), os Avisos aos Navegantes nem os equipamentos obrigatórios exigidos pela Autoridade Marítima (NORMAM).';

    const p3 = document.createElement('p');
    p3.className = 'text-xs opacity-80';
    p3.textContent =
      'Respeite o Zoneamento de Usos do Espelho d’Água (Decreto Distrital nº 39.555/2018), os limites de velocidade e as áreas de segurança próximas às pontes e barragem.';

    body.append(p1, p2, p3);

    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className =
      'hud-pill-active mt-1 w-full cursor-pointer rounded-xl border py-3 text-sm font-black uppercase tracking-wide transition active:scale-[0.99]';
    acceptBtn.textContent = 'Entendi e Concordo';
    acceptBtn.addEventListener('click', () => {
      this.acceptAndClose();
    });

    card.append(header, body, acceptBtn);
    overlay.appendChild(card);
    parent.appendChild(overlay);
    this.overlay = overlay;
  }

  acceptAndClose() {
    try {
      window.localStorage.setItem(DISCLAIMER_STORAGE_KEY, 'true');
    } catch {
      // Ignora erro se storage estiver bloqueado em aba privada restrita.
    }

    this.overlay?.remove();
    this.overlay = null;
  }
}
