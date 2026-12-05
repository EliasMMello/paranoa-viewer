# Paranoá Viewer — Plotter Náutico Web (Lago Paranoá)

Aplicação Web de alta performance para auxílio à navegação recreativa no **Lago Paranoá (Brasília-DF)**, projetada com motor WebGL (`maplibre-gl`), arquitetura **BYOC (*Bring Your Own Chart*)** para a **Carta Náutica 2792** (DHN/Marinha do Brasil) e suporte futuro ao **Zoneamento de Usos do Espelho d'Água** (Decreto Distrital nº 39.555/2018).

---

## Termos de Uso e Licenciamento

**All Rights Reserved — Projeto *Source-Available* para uso pessoal gratuito.**

- O código-fonte é disponibilizado exclusivamente para consulta e **uso pessoal não comercial gratuito**.
- Não é concedida licença open-source; são vedadas a redistribuição comercial, revenda ou incorporação em produtos de terceiros sem autorização prévia e expressa do autor.
- Este repositório **não contém** arquivos da Carta Náutica 2792 (`.kap`, `.bsb` ou tiles derivados), respeitando integralmente os direitos autorais da Diretoria de Hidrografia e Navegação (DHN) / Marinha do Brasil.

---

## Aviso Náutico (Disclaimer)

> **Uso exclusivamente informativo e recreativo.** Este aplicativo **não substitui** as cartas náuticas oficiais atualizadas, os Avisos aos Navegantes, nem os equipamentos obrigatórios exigidos pela Autoridade Marítima Brasileira (NORMAM) ou pelas normas locais aplicáveis ao Lago Paranoá. A responsabilidade pela segurança da embarcação e da navegação é integralmente do comandante.

---

## Como Baixar e Importar a Carta Náutica 2792 (BYOC)

Por questões de direitos autorais, você deve baixar gratuitamente a carta oficial diretamente no portal da Marinha do Brasil e importá-la localmente no aplicativo (os dados permanecem salvos apenas no **IndexedDB** do seu navegador):

1. Acesse o site oficial do **Centro de Hidrografia da Marinha (CHM)** / **Marinha do Brasil** na seção de **Cartas Náuticas Raster (BSB / `.kap`)**:
   - Portal principal: [marinha.mil.br/chm](https://www.marinha.mil.br/chm/) → *Dados e Produtos* → *Cartas Náuticas* → *Cartas Raster (BSB)*.
2. Localize na lista de cartas fluviais/lacustres ou por número a **Carta 2792 — Lago Paranoá**.
3. Faça o download do pacote compactado oficial (`.zip`) contendo o arquivo `.kap` (formato BSB).
4. Abra o **Paranoá Viewer** no navegador e clique em **"Importar Carta (.ZIP / .KAP)"** na barra superior.
5. Selecione o arquivo `.zip` baixado (ou o `.kap` extraído). Os dados ficam armazenados localmente no navegador via IndexedDB.

---

## Arquitetura da Fase 1 (Zero Build • Direto no GitHub Pages)

Nesta **Fase 1**, o repositório não utiliza `node_modules/`, bundler local nem etapa de compilação: todas as bibliotecas são carregadas diretamente no navegador via **ES Modules (`importmap`) e CDN** (esta fase ainda não contempla o modo offline).

- **ES Modules nativos (ES2022) + Import Map**
- **MapLibre GL JS** (via CDN) — Renderização WebGL a 60 FPS com suporte a rotação (`bearing`) e modos *Norte* / *Proa*
- **Tailwind CSS Browser v4** (via CDN) — Interface embarcada responsiva em `100dvh` com alto contraste (`DAY`, `DSK`, `NGT`)
- **Geofencing leve** (via CDN) — `@turf/boolean-point-in-polygon`, `@turf/point-to-line-distance`, `@turf/helpers`
- **Descompactação local** (via CDN) — `fflate`
- **Armazenamento local** (via CDN) — `idb-keyval` (IndexedDB)

---

## Como Publicar no GitHub Pages (ou Rodar Localmente)

### Publicação no GitHub Pages
1. Envie os arquivos deste repositório para o GitHub (branch `main`).
2. Acesse **Settings → Pages** no repositório.
3. Em **Build and deployment → Source**, selecione **Deploy from a branch**.
4. Escolha a branch **`main`** e a pasta **`/ (root)`**, depois clique em **Save**.
5. O aplicativo funcionará diretamente na URL pública gerada pelo GitHub Pages (ex.: `https://<seu-usuario>.github.io/<seu-repositorio>/`), já com HTTPS habilitado para funcionamento do GPS (`navigator.geolocation`).

### Execução Local (Qualquer Servidor Estático)
Como ES Modules exigem protocolo HTTP(S), basta servir a raiz do projeto com qualquer servidor estático simples (ex.: Python ou extensão *Live Server*):

```bash
python -m http.server 8080
```

Depois acesse `http://localhost:8080`.

---

## Roadmap

- **Fase 1 (Atual):** Estrutura enxuta sem `node_modules`, importação de bibliotecas via CDN, shell de interface `100dvh` pronto para GitHub Pages, MapLibre centrado no Lago Paranoá, HUD náutico com alto contraste, serviços de GPS/Geofencing/Parser e modal de disclaimer.
- **Fase 2:** Parser binário `.KAP` (BSB) em navegador via `fflate` + renderização georreferenciada e paletas (`DAY`, `DSK`, `NGT`) no IndexedDB.
- **Fase 3:** Camadas GeoJSON WGS-84 do Decreto Distrital nº 39.555/2018, pontes/perigos, pontos de apoio náutico, alertas de geofencing em tempo real e empacotamento offline (Service Worker).
