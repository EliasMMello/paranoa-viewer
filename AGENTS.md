# AGENTS.md — Diretrizes Obrigatórias do Repositório

Este documento define as regras arquiteturais, legais e técnicas que **devem** ser seguidas em todas as alterações e fases de desenvolvimento do **Paranoá Viewer**.

## 1. Arquitetura BYOC (Bring Your Own Chart) & Copyright
- **PROIBIDO** adicionar ao repositório arquivos `.kap`, `.bsb`, imagens raster, MBTiles ou tiles gerados da **Carta Náutica 2792** (DHN / Marinha do Brasil).
- A Carta 2792 deve ser obtida diretamente pelo usuário final nos canais oficiais do Centro de Hidrografia da Marinha (CHM) e importada localmente no navegador via seletor de arquivos (`.zip` ou `.kap`).
- Os dados da carta decodificados ou armazenados em cache devem residir **exclusivamente** no **IndexedDB** local do dispositivo do usuário (`idb-keyval`), nunca enviados para servidores externos nem versionados no Git.

## 2. Padrão de Coordenadas (GeoJSON)
- Todos os arquivos `.geojson` em `public/data/` devem utilizar estritamente o sistema de referência espacial **WGS-84 (`EPSG:4326`)** com ordem de coordenadas **`[longitude, latitude]`** (conforme RFC 7946).
- É proibido commitar dados em UTM, SIRGAS 2000 projetado ou `[latitude, longitude]` invertido.

## 3. Arquitetura Leve, Alto Contraste & Deploy Direto no GitHub Pages
- **Sem pastas pesadas no código-fonte:** Na Fase 1, o projeto opera com **ES Modules nativos do navegador (`.js` + `importmap`)** requisitando bibliotecas leves diretamente via CDN (`maplibre-gl`, `@turf/boolean-point-in-polygon`, `@turf/point-to-line-distance`, `@turf/helpers`, `fflate`, `idb-keyval` e Tailwind CSS Browser), sem `node_modules/`, sem bundler local e sem etapas de build obrigatórias para publicação direta no **GitHub Pages**.
- **Caminhos relativos:** Todos os links internos (`./src/...`, `./public/data/...`, `./manifest.webmanifest`) devem usar caminhos relativos (`./`) para compatibilidade com subdiretórios de repositório no GitHub Pages (`https://<usuario>.github.io/<repositorio>/`).
- **Escopo da Fase 1 (Online):** Esta primeira fase **não** contempla o modo offline (o carregamento das bibliotecas via CDN exige conexão ativa com a internet). O suporte offline-first via Service Worker será tratado em fase posterior.
- **Zero bibliotecas pesadas:** Importar apenas submódulos específicos do Turf (`@turf/boolean-point-in-polygon`, `@turf/point-to-line-distance`, `@turf/helpers`), nunca o pacote completo `@turf/turf`.
- **60 FPS em WebGL:** O mapa deve operar via `maplibre-gl` evitando re-renderizações desnecessárias no thread principal durante atualizações de GPS.
- **Legibilidade sob sol forte:** A interface embarcada (HUD) deve manter contraste máximo, tipografia tabular (`tabular-nums`), alvos de toque confortáveis para uso em embarcações e suporte completo às paletas náuticas **`DAY`** (Dia / Sol Forte), **`DSK`** (Crepúsculo) e **`NGT`** (Noturno / Visão Noturna).

## 4. Licenciamento (*Source-Available*)
- Este é um projeto **Source-Available (*All Rights Reserved*)** destinado ao uso pessoal gratuito.
- **NÃO** adicione arquivo `LICENSE` open-source (MIT, Apache, GPL, etc.) nem cabeçalhos de licença livre ao repositório.

## 5. Estrutura Canônica de Diretórios
- `public/data/` — Arquivos `.geojson` estáticos em WGS-84 (zonas do Decreto Distrital nº 39.555/2018, pontes/perigos, apoio náutico, comércio/lazer e pesca/esportes).
- `src/core/chart-parser/` — Leitura de pacotes `.zip`/`.kap`, gestão de paletas (`DAY`, `DSK`, `NGT`) e persistência local no IndexedDB.
- `src/core/gps/` — Serviço baseado em `navigator.geolocation.watchPosition` (posição, velocidade em nós e rumo COG).
- `src/core/geofencing/` — Detecção de zona ativa (Decreto 39.555/2018) e alertas de proximidade.
- `src/components/map/` — Wrapper e camadas do MapLibre GL JS.
- `src/components/hud/` — Componentes minimalistas da interface embarcada (barra superior, HUD inferior e modal de disclaimer).

## 6. Qualidade de Código
- ES Modules padrão ES2022 com JSDoc tipado (`@typedef`, `@param`, `@returns`), sem dependências de compilação local e sem erros de console/sintaxe no navegador.
