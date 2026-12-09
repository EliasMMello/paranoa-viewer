# AGENTS.md — Diretrizes Obrigatórias do Repositório

Este documento define as regras arquiteturais, legais e técnicas que **devem** ser seguidas em todas as alterações e fases de desenvolvimento do **Paranoá Viewer**.

## 1. Arquitetura BYOC (Bring Your Own Chart) & Copyright
- **PROIBIDO** adicionar ao repositório arquivos `.kap`, `.bsb`, imagens raster, MBTiles ou tiles gerados da **Carta Náutica 2792** (DHN / Marinha do Brasil).
- A Carta 2792 deve ser obtida diretamente pelo usuário final nos canais oficiais do Centro de Hidrografia da Marinha (CHM) e importada localmente no navegador via seletor de arquivos (`.zip` ou `.kap`).
- Os dados da carta decodificados ou armazenados em cache devem residir **exclusivamente** no **IndexedDB** local do dispositivo do usuário (`idb-keyval`), nunca enviados para servidores externos nem versionados no Git.

## 2. Padrão de Coordenadas (GeoJSON)
- Todos os arquivos `.geojson` em `data/` devem utilizar estritamente o sistema de referência espacial **WGS-84 (`EPSG:4326`)** com ordem de coordenadas **`[longitude, latitude]`** (conforme RFC 7946).
- É proibido commitar dados em UTM, SIRGAS 2000 ou SICAD (Astro Chuá) sem reprojeção prévia para WGS-84.
- Todos os arquivos GeoJSON em `data/` devem seguir o schema uniforme de propriedades: `id`, `nome`, `camada`, `nivel_alerta`, `vel_max_nos`, `regras`, `detalhes` (e `zona_codigo` nas feições de `zonas_decreto.geojson`).
- A fonte oficial do zoneamento do Decreto Distrital nº 39.555/2018 é o **snapshot estático em `data/zonas_decreto.geojson`**, extraído do `MapServer` oficial do IBRAM-DF (`onda.ibram.df.gov.br`, camadas `1` a `8`, reprojetado para `EPSG:4326`), **sem dependência de Python** e **sem chamadas online ao servidor ArcGIS em tempo de execução** (operação 100% local/offline).

## 3. Arquitetura Vanilla HTML5/CSS3/JS + CDN & Deploy Direto no GitHub Pages
- **Zero bundler / zero `node_modules/`:** O projeto utiliza **HTML5, CSS3 e JavaScript puro (Vanilla ES Modules)** executado diretamente pelo **GitHub Pages**, sem etapa de build Node.js e sem pastas pesadas versionadas.
- **Bibliotecas via CDN (`importmap`):** As dependências (`maplibre-gl`, `@turf/boolean-point-in-polygon`, `@turf/point-to-line-distance`, `@turf/helpers`, `fflate`, `idb-keyval` e Tailwind CSS Browser) são requisitadas via CDN no `index.html`.
- **Caminhos relativos:** Todos os links internos (`./data/...`, `./js/...`, `./src/...`, `./manifest.webmanifest`) devem usar caminhos relativos (`./`) para compatibilidade com subdiretórios de repositório no GitHub Pages (`https://<usuario>.github.io/<repositorio>/`).
- **60 FPS em WebGL:** O mapa deve operar via `maplibre-gl` evitando re-renderizações desnecessárias no thread principal durante atualizações de GPS.
- **Legibilidade sob sol forte:** A interface embarcada (HUD e Bottom Sheet) deve manter contraste máximo, tipografia tabular (`tabular-nums`), alvos de toque confortáveis para uso em embarcações e suporte completo às paletas náuticas **`DAY`**, **`DSK`** e **`NGT`**.

## 4. Licenciamento (*Source-Available*)
- Este é um projeto **Source-Available (*All Rights Reserved*)** destinado ao uso pessoal gratuito.
- **NÃO** adicione arquivo `LICENSE` open-source (MIT, Apache, GPL, etc.) nem cabeçalhos de licença livre ao repositório.

## 5. Estrutura Canônica de Diretórios
- `data/` — Arquivos `.geojson` estáticos em WGS-84 (`zonas_decreto.geojson` oficial do IBRAM + `pontes_perigos.geojson`, `apoio_nautico.geojson`, `lazer_comercio.geojson`, `pesca_esportes.geojson`).
- `js/` — Motor de camadas MapLibre e clusterização (`layers.js`) e cartão de inspeção Bottom Sheet (`ui.js`).
- `src/core/chart-parser/` — Decodificador binário BSB `.zip`/`.kap`, gestão de paletas (`DAY`, `DSK`, `NGT`) e persistência local no IndexedDB.
- `src/core/gps/` — Serviço baseado em `navigator.geolocation.watchPosition` (posição, velocidade em nós e rumo COG).
- `src/core/geofencing/` — Detecção de zona ativa (Decreto 39.555/2018) e alertas de proximidade.
- `src/components/map/` — Wrapper e instância do MapLibre GL JS.
- `src/components/hud/` — Componentes minimalistas da interface embarcada (barra superior, HUD inferior e modal de disclaimer).

## 6. Qualidade de Código
- ES Modules padrão ES2022 com JSDoc tipado (`@typedef`, `@param`, `@returns`), sem dependências de compilação local e sem erros de console/sintaxe no navegador.
