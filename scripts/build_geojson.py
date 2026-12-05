#!/usr/bin/env python3
"""
Gera os 5 arquivos GeoJSON estáticos do Lago Paranoá em WGS-84 (EPSG:4326)
a partir de coordenadas oficiais SICAD (Astro Chuá UTM 23S) e referências locais.

Uso:
    python scripts/build_geojson.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

# Parâmetros geodésicos:
# SICAD / Astro Chuá: +ellps=intl +towgs84=-144.35,242.88,-33.22,0,0,0,0
INTL_A = 6378388.0
INTL_F = 1.0 / 297.0
INTL_E2 = 2.0 * INTL_F - INTL_F * INTL_F

WGS84_A = 6378137.0
WGS84_F = 1.0 / 298.257223563
WGS84_E2 = 2.0 * WGS84_F - WGS84_F * WGS84_F

TOWGS84_DX = -144.35
TOWGS84_DY = 242.88
TOWGS84_DZ = -33.22

UTM_K0 = 0.9996
UTM_ZONE23_LON0_RAD = math.radians(-45.0)
UTM_FALSE_EASTING = 500000.0
UTM_FALSE_NORTHING_SOUTH = 10000000.0

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def sicad_utm23s_to_wgs84(easting: float, northing: float) -> tuple[float, float]:
    """
    Converte UTM Zona 23S (SICAD / Astro Chuá) para WGS-84 [longitude, latitude].
    Implementação exata equivalente a:
      +proj=utm +zone=23 +south +ellps=intl +towgs84=-144.35,242.88,-33.22,0,0,0,0
    """
    # 1. UTM inversa sobre o elipsoide Internacional 1924 (Hayford)
    x = easting - UTM_FALSE_EASTING
    y = northing - UTM_FALSE_NORTHING_SOUTH

    e2 = INTL_E2
    e4 = e2 * e2
    e6 = e4 * e2
    ep2 = e2 / (1.0 - e2)

    m = y / UTM_K0
    mu = m / (INTL_A * (1.0 - e2 / 4.0 - 3.0 * e4 / 64.0 - 5.0 * e6 / 256.0))

    e1 = (1.0 - math.sqrt(1.0 - e2)) / (1.0 + math.sqrt(1.0 - e2))
    j1 = 3.0 * e1 / 2.0 - 27.0 * (e1**3) / 32.0
    j2 = 21.0 * (e1**2) / 16.0 - 55.0 * (e1**4) / 32.0
    j3 = 151.0 * (e1**3) / 96.0
    j4 = 1097.0 * (e1**4) / 512.0

    fp = (
        mu
        + j1 * math.sin(2.0 * mu)
        + j2 * math.sin(4.0 * mu)
        + j3 * math.sin(6.0 * mu)
        + j4 * math.sin(8.0 * mu)
    )

    sin_fp = math.sin(fp)
    cos_fp = math.cos(fp)
    tan_fp = math.tan(fp)

    c1 = ep2 * cos_fp * cos_fp
    t1 = tan_fp * tan_fp
    n1 = INTL_A / math.sqrt(1.0 - e2 * sin_fp * sin_fp)
    r1 = INTL_A * (1.0 - e2) / ((1.0 - e2 * sin_fp * sin_fp) ** 1.5)
    d = x / (n1 * UTM_K0)

    lat_intl = fp - (n1 * tan_fp / r1) * (
        (d * d) / 2.0
        - (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1 * c1 - 9.0 * ep2) * (d**4) / 24.0
        + (61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1 * t1 - 252.0 * ep2 - 3.0 * c1 * c1)
        * (d**6)
        / 720.0
    )

    lon_intl = UTM_ZONE23_LON0_RAD + (
        d
        - (1.0 + 2.0 * t1 + c1) * (d**3) / 6.0
        + (5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1 * c1 + 8.0 * ep2 + 24.0 * t1 * t1)
        * (d**5)
        / 120.0
    ) / cos_fp

    # 2. Geodésica (Astro Chuá) -> ECEF
    sin_lat = math.sin(lat_intl)
    cos_lat = math.cos(lat_intl)
    n_intl = INTL_A / math.sqrt(1.0 - INTL_E2 * sin_lat * sin_lat)

    x_ecef = n_intl * cos_lat * math.cos(lon_intl)
    y_ecef = n_intl * cos_lat * math.sin(lon_intl)
    z_ecef = n_intl * (1.0 - INTL_E2) * sin_lat

    # 3. Translação geocêntrica para WGS-84
    xw = x_ecef + TOWGS84_DX
    yw = y_ecef + TOWGS84_DY
    zw = z_ecef + TOWGS84_DZ

    # 4. ECEF -> Geodésica WGS-84 (método iterativo)
    lon_wgs = math.atan2(yw, xw)
    p = math.hypot(xw, yw)
    lat_wgs = math.atan2(zw, p * (1.0 - WGS84_E2))

    for _ in range(5):
        sin_l = math.sin(lat_wgs)
        n_wgs = WGS84_A / math.sqrt(1.0 - WGS84_E2 * sin_l * sin_l)
        lat_wgs = math.atan2(zw + WGS84_E2 * n_wgs * sin_l, p)

    return (round(math.degrees(lon_wgs), 7), round(math.degrees(lat_wgs), 7))


def meters_to_deg_offsets(lat_deg: float) -> tuple[float, float]:
    """Retorna (metros_por_grau_lng, metros_por_grau_lat) no elipsoide WGS-84."""
    lat_rad = math.radians(lat_deg)
    sin_lat = math.sin(lat_rad)
    denom = 1.0 - WGS84_E2 * sin_lat * sin_lat
    rn = WGS84_A / math.sqrt(denom)
    rm = WGS84_A * (1.0 - WGS84_E2) / (denom**1.5)
    m_per_deg_lat = math.radians(1.0) * rm
    m_per_deg_lng = math.radians(1.0) * rn * math.cos(lat_rad)
    return m_per_deg_lng, m_per_deg_lat


def circle_polygon(
    lng: float, lat: float, radius_m: float, steps: int = 32
) -> dict[str, Any]:
    """Cria um Polygon circular geodésico (sentido anti-horário, RFC 7946)."""
    m_lng, m_lat = meters_to_deg_offsets(lat)
    ring: list[list[float]] = []
    for i in range(steps):
        angle = (2.0 * math.pi * i) / steps
        dx = (radius_m * math.cos(angle)) / m_lng
        dy = (radius_m * math.sin(angle)) / m_lat
        ring.append([round(lng + dx, 7), round(lat + dy, 7)])
    ring.append(list(ring[0]))
    return {"type": "Polygon", "coordinates": [ring]}


def oriented_box_polygon(
    center_lng: float,
    center_lat: float,
    length_m: float,
    width_m: float,
    azimuth_deg: float = 0.0,
) -> dict[str, Any]:
    """Cria uma faixa retangular orientada (ex.: prainha ou barragem)."""
    m_lng, m_lat = meters_to_deg_offsets(center_lat)
    rad = math.radians(azimuth_deg)
    cos_a = math.cos(rad)
    sin_a = math.sin(rad)

    half_l = length_m / 2.0
    half_w = width_m / 2.0

    # Sentido anti-horário no plano local (eixo X=Leste, Y=Norte)
    local_corners = [
        (-half_w, -half_l),
        (half_w, -half_l),
        (half_w, half_l),
        (-half_w, half_l),
    ]

    ring: list[list[float]] = []
    for lx, ly in local_corners:
        east_m = lx * cos_a + ly * sin_a
        north_m = -lx * sin_a + ly * cos_a
        ring.append(
            [
                round(center_lng + east_m / m_lng, 7),
                round(center_lat + north_m / m_lat, 7),
            ]
        )
    ring.append(list(ring[0]))
    return {"type": "Polygon", "coordinates": [ring]}


def make_feature(
    feature_id: str,
    nome: str,
    camada: str,
    nivel_alerta: str,
    vel_max_nos: int | float | None,
    regras: str,
    detalhes: str,
    geometry: dict[str, Any],
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    props: dict[str, Any] = {
        "id": feature_id,
        "nome": nome,
        "camada": camada,
        "nivel_alerta": nivel_alerta,
        "vel_max_nos": vel_max_nos,
        "regras": regras,
        "detalhes": detalhes,
    }
    if extra:
        props.update(extra)
    return {
        "type": "Feature",
        "properties": props,
        "geometry": geometry,
    }


def build_zonas_decreto() -> dict[str, Any]:
    features: list[dict[str, Any]] = []

    # Zona III — Área Central (Motonáutica): desenhada primeiro para ficar abaixo das zonas restritivas
    zona_iii_ring = [
        [-47.8780, -15.7520],
        [-47.8720, -15.7850],
        [-47.8680, -15.8150],
        [-47.8720, -15.8340],
        [-47.8580, -15.8380],
        [-47.8320, -15.8260],
        [-47.8120, -15.8140],
        [-47.7920, -15.8020],
        [-47.7900, -15.7740],
        [-47.8060, -15.7540],
        [-47.8340, -15.7460],
        [-47.8580, -15.7470],
        [-47.8780, -15.7520],
    ]
    features.append(
        make_feature(
            "zona-iii-motonautica",
            "Zona III — Área Central de Motonáutica",
            "zonas",
            "info",
            None,
            "Permitida navegação motorizada e esportes náuticos fora das faixas de restrição (Zonas I, II, IV a VIII).",
            "Decreto DF nº 39.555/2018 • Espelho central do Lago Paranoá sem preenchimento opaco para preservar a leitura da Carta 2792.",
            {"type": "Polygon", "coordinates": [zona_iii_ring]},
            {"zona_codigo": "ZONA_III"},
        )
    )

    # Zona II — Faixas representativas de 300m das margens (Náutica Não Motorizada)
    zona_ii_trechos = [
        ("zona-ii-lago-norte", "Zona II — Faixa Marginal Lago Norte (300m)", -47.8480, -15.7560, 1800, 300, 78),
        ("zona-ii-peninsula", "Zona II — Faixa Marginal Península dos Ministros (300m)", -47.8410, -15.8240, 1500, 300, 62),
        ("zona-ii-sces", "Zona II — Faixa Marginal SCES / Clubes Sul (300m)", -47.8615, -15.8120, 1600, 300, 18),
    ]
    for fid, nome, lng, lat, length_m, width_m, az in zona_ii_trechos:
        features.append(
            make_feature(
                fid,
                nome,
                "zonas",
                "atencao",
                5,
                "Uso preferencial para náutica não motorizada (faixa de 300m das margens). Embarcações motorizadas apenas em trânsito perpendicular a baixa velocidade.",
                "Decreto DF nº 39.555/2018 • Zona II: proteção aos praticantes de remo, vela ligeira, stand-up paddle e canoagem.",
                oriented_box_polygon(lng, lat, length_m, width_m, az),
                {"zona_codigo": "ZONA_II"},
            )
        )

    # Zona VIII — Restrição Ambiental (buffers de 500m nas embocaduras de tributários)
    tributarios = [
        ("zona-viii-torto", "Zona VIII — Embocadura Rib. do Torto / Piscinão Lago Norte", -47.8780, -15.7365),
        ("zona-viii-bananal", "Zona VIII — Embocadura Rib. Bananal", -47.8825, -15.7445),
        ("zona-viii-olhos-dagua", "Zona VIII — Embocadura Cór. Olhos D'Água", -47.8575, -15.7435),
        ("zona-viii-taquari", "Zona VIII — Embocadura Cór. Taquari", -47.8445, -15.7390),
        ("zona-viii-manoel-francisco", "Zona VIII — Embocadura Cór. Manoel Francisco", -47.8280, -15.7360),
        ("zona-viii-antas", "Zona VIII — Embocadura Cór. das Antas", -47.8130, -15.7420),
        ("zona-viii-rasgado", "Zona VIII — Embocadura Cór. Rasgado", -47.7980, -15.7520),
        ("zona-viii-canjerana", "Zona VIII — Embocadura Cór. Canjerana", -47.7935, -15.7685),
        ("zona-viii-jaburu", "Zona VIII — Lagoa do Jaburu", -47.8240, -15.7995),
        ("zona-viii-cabeca-veado", "Zona VIII — Embocadura Rib. Cabeça de Veado", -47.8485, -15.8445),
        ("zona-viii-gama", "Zona VIII — Embocadura Rib. do Gama", -47.8710, -15.8515),
        ("zona-viii-riacho-fundo", "Zona VIII — Embocadura Rib. Riacho Fundo (até Ponte das Garças)", -47.9015, -15.8425),
    ]
    for fid, nome, lng, lat in tributarios:
        features.append(
            make_feature(
                fid,
                nome,
                "zonas",
                "restrito",
                5,
                "Proibidos motonáutica e pesca (raio de 500m na embocadura do tributário).",
                "Decreto DF nº 39.555/2018 • Zona VIII (Restrição Ambiental): área sensível de assoreamento, vegetação ripária e reprodução da ictiofauna.",
                circle_polygon(lng, lat, 500.0),
                {"zona_codigo": "ZONA_VIII", "pesca_proibida": True},
            )
        )

    # Zona IV — Diluição ETE Norte e ETE Sul (buffers de 100m)
    etes = [
        ("zona-iv-ete-norte", "Zona IV — Lançamento ETE Norte (Caesb)", -47.8685, -15.7485),
        ("zona-iv-ete-sul", "Zona IV — Lançamento ETE Sul (Caesb)", -47.9055, -15.8395),
    ]
    for fid, nome, lng, lat in etes:
        features.append(
            make_feature(
                fid,
                nome,
                "zonas",
                "restrito",
                5,
                "Não recomendados banho, náutica não motorizada e pesca na zona de mistura/diluição (100m).",
                "Decreto DF nº 39.555/2018 • Zona IV: área de lançamento de efluentes tratados das Estações de Tratamento de Esgotos.",
                circle_polygon(lng, lat, 100.0),
                {"zona_codigo": "ZONA_IV", "pesca_proibida": True},
            )
        )

    # Zona I — Uso Preferencial para Banho (9 prainhas oficiais, faixas de 100m)
    prainhas = [
        ("zona-i-ml05", "Zona I — Prainha ML 05 Lago Norte", -47.8435, -15.7515, 75),
        ("zona-i-ql11", "Zona I — Praia SHIN QL 11", -47.8210, -15.7485, 85),
        ("zona-i-garcas", "Zona I — Parque Ecológico das Garças", -47.8570, -15.7625, 35),
        ("zona-i-concha", "Zona I — Cais da Concha Acústica", -47.8665, -15.7865, 25),
        ("zona-i-ermida", "Zona I — Orla da Ermida Dom Bosco", -47.8105, -15.8020, 110),
        ("zona-i-ponte-jk", "Zona I — Praia da Ponte JK", -47.8285, -15.8225, 90),
        ("zona-i-peninsula", "Zona I — Península dos Ministros", -47.8340, -15.8195, 55),
        ("zona-i-anfiteatro", "Zona I — Anfiteatro Natural do Lago Sul", -47.8550, -15.8335, 70),
        ("zona-i-orixas", "Zona I — Praça dos Orixás", -47.8825, -15.8330, 80),
    ]
    for fid, nome, lng, lat, az in prainhas:
        features.append(
            make_feature(
                fid,
                nome,
                "zonas",
                "atencao",
                2,
                "Proibido motor, exceto atracação a velocidade inferior a 2 nós.",
                "Decreto DF nº 39.555/2018 • Zona I (Uso Preferencial para Banho): faixa de 100m junto à orla com prioridade absoluta aos banhistas.",
                oriented_box_polygon(lng, lat, 220.0, 100.0, az),
                {"zona_codigo": "ZONA_I"},
            )
        )

    # Zona V — Captação Caesb (conversão oficial SICAD -> WGS-84 + buffer 100m)
    captacoes_sicad = [
        (
            "zona-v-caesb-norte",
            "Zona V — Captação Caesb (Cór. Capoeira do Bálsamo / Lago Norte)",
            196583.641,
            8257468.037,
        ),
        (
            "zona-v-caesb-barragem",
            "Zona V — Captação Caesb (Cór. Retiro Velho / Próx. Barragem)",
            201085.062,
            8251734.268,
        ),
    ]
    for fid, nome, easting, northing in captacoes_sicad:
        lng, lat = sicad_utm23s_to_wgs84(easting, northing)
        features.append(
            make_feature(
                fid,
                nome,
                "zonas",
                "proibido",
                0,
                "Proibidos banho, náutica não motorizada, motonáutica e pesca (raio 100m).",
                f"Decreto DF nº 39.555/2018 • Zona V (Captação de Água Caesb). Origem SICAD UTM 23S: {easting:.3f} E, {northing:.3f} N -> WGS-84: {lng:.6f}, {lat:.6f}.",
                circle_polygon(lng, lat, 100.0),
                {"zona_codigo": "ZONA_V", "pesca_proibida": True},
            )
        )

    # Zona VI — Barragem do Lago Paranoá (faixa de 100m)
    features.append(
        make_feature(
            "zona-vi-barragem",
            "Zona VI — Barragem do Lago Paranoá (CEB / Neoenergia)",
            "zonas",
            "proibido",
            0,
            "Proibição total de aproximação, navegação, banho e pesca na faixa de 100m da barragem e vertedouro.",
            "Decreto DF nº 39.555/2018 • Zona VI: risco crítico de sucção hidráulica e abertura de comportas.",
            oriented_box_polygon(-47.7835, -15.7975, 420.0, 100.0, 12.0),
            {"zona_codigo": "ZONA_VI", "pesca_proibida": True},
        )
    )

    # Zona VII — Segurança Nacional
    seguranca_nacional = [
        (
            "zona-vii-alvorada",
            "Zona VII — Orla do Palácio da Alvorada",
            -47.8205,
            -15.7925,
            450.0,
            140.0,
            40.0,
        ),
        (
            "zona-vii-fuzileiros",
            "Zona VII — Grupamento de Fuzileiros Navais de Brasília",
            -47.8555,
            -15.7885,
            320.0,
            130.0,
            15.0,
        ),
    ]
    for fid, nome, lng, lat, length_m, width_m, az in seguranca_nacional:
        features.append(
            make_feature(
                fid,
                nome,
                "zonas",
                "proibido",
                0,
                "Proibição total de navegação, fundeio, banho e pesca em área de segurança militar/presidencial.",
                "Decreto DF nº 39.555/2018 • Zona VII (Segurança Nacional): área monitorada com acesso interditado a embarcações civis.",
                oriented_box_polygon(lng, lat, length_m, width_m, az),
                {"zona_codigo": "ZONA_VII", "pesca_proibida": True},
            )
        )

    return {"type": "FeatureCollection", "features": features}


def build_pontes_perigos() -> dict[str, Any]:
    features = [
        # Linhas das pontes
        make_feature(
            "ponte-jk-eixo",
            "Ponte Juscelino Kubitschek (Ponte JK)",
            "navegacao",
            "atencao",
            5,
            "Reduzir velocidade ao cruzar os arcos. Manter atenção ao tráfego em sentido oposto e aos pilares.",
            "Vão navegável central sob os três arcos metálicos (calado aéreo estimado ~16m no arco central em cota normal 1000m).",
            {
                "type": "LineString",
                "coordinates": [[-47.8342, -15.8223], [-47.8246, -15.8239]],
            },
        ),
        make_feature(
            "ponte-jk-ponto",
            "Vão Navegável — Ponte JK",
            "navegacao",
            "atencao",
            5,
            "Priorizar passagem pelo vão central sinalizado; proibida atracação nos pilares.",
            "Calado aéreo confortável no arco central; atenção a rajadas de vento e esteiras cruzadas nos fins de semana.",
            {"type": "Point", "coordinates": [-47.8294, -15.8231]},
        ),
        make_feature(
            "ponte-honestino-eixo",
            "Ponte Honestino Guimarães (Antiga Costa e Silva)",
            "navegacao",
            "atencao",
            5,
            "Manter velocidade de segurança ao cruzar sob o tabuleiro; atenção a embarcações de remo.",
            "Vão navegável principal com calado aéreo aproximado de 12m em cota operacional normal.",
            {
                "type": "LineString",
                "coordinates": [[-47.8615, -15.8202], [-47.8537, -15.8224]],
            },
        ),
        make_feature(
            "ponte-honestino-ponto",
            "Vão Navegável — Ponte Honestino Guimarães",
            "navegacao",
            "atencao",
            5,
            "Atenção ao canal de passagem entre pilares e intenso fluxo do SCES / Pontão.",
            "Trecho com raias de remo/canoagem nas proximidades. Proibido fundeio sob a ponte.",
            {"type": "Point", "coordinates": [-47.8576, -15.8213]},
        ),
        make_feature(
            "ponte-garcas-eixo",
            "Ponte das Garças",
            "navegacao",
            "atencao",
            3,
            "Calado aéreo reduzido. Proibida motonáutica a montante (Zona VIII — Riacho Fundo).",
            "Ponte baixa na extremidade sul do Lago Paranoá; limite de navegação motorizada em direção à embocadura do Riacho Fundo.",
            {
                "type": "LineString",
                "coordinates": [[-47.8902, -15.8394], [-47.8854, -15.8414]],
            },
        ),
        make_feature(
            "ponte-garcas-ponto",
            "Alerta de Calado — Ponte das Garças",
            "navegacao",
            "atencao",
            3,
            "Verificar altura da embarcação/mastro antes de aproximar. Restrição ambiental a oeste.",
            "Calado aéreo baixo (~4m em cota normal) e proximidade da Zona VIII (Rib. Riacho Fundo).",
            {"type": "Point", "coordinates": [-47.8878, -15.8404]},
        ),
        make_feature(
            "ponte-bragueto-eixo",
            "Ponte do Bragueto",
            "navegacao",
            "atencao",
            3,
            "Calado aéreo muito reduzido; área rasa com restrição ambiental (Zona VIII) no braço do Torto.",
            "Ponte baixa no extremo norte; navegação restrita a embarcações de pequeno calado sem mastro.",
            {
                "type": "LineString",
                "coordinates": [[-47.8848, -15.7356], [-47.8816, -15.7380]],
            },
        ),
        make_feature(
            "ponte-bragueto-ponto",
            "Alerta de Calado — Ponte do Bragueto",
            "navegacao",
            "atencao",
            3,
            "Passagem restrita a embarcações baixas; atenção a bancos de areia e assoreamento.",
            "Localizada na confluência com o Ribeirão do Torto (Zona VIII).",
            {"type": "Point", "coordinates": [-47.8832, -15.7368]},
        ),
        make_feature(
            "ilha-paranoa-perigo",
            "Ilha do Paranoá (Ilha dos Clubes) — Baixios e Pedras",
            "navegacao",
            "restrito",
            5,
            "Manter resguardo mínimo de segurança ao contornar a ilha; risco de encalhe em afloramentos rochosos.",
            "A Carta 2792 indica baixios rasos e pedras submersas no entorno da Ilha do Paranoá, agravados em períodos de seca.",
            {"type": "Point", "coordinates": [-47.8335, -15.7920]},
        ),
        make_feature(
            "ilha-paranoa-halo",
            "Zona de Baixios — Entorno da Ilha do Paranoá",
            "navegacao",
            "restrito",
            5,
            "Navegação cautelosa obrigatória; evitar corte rente à margem da ilha.",
            "Contorno aproximado dos baixios ao redor da Ilha do Paranoá.",
            circle_polygon(-47.8335, -15.7920, 180.0),
        ),
        make_feature(
            "capitania-fluvial-brasilia",
            "Capitania Fluvial de Brasília (Marinha do Brasil)",
            "navegacao",
            "info",
            None,
            "Autoridade Marítima local • Canal 16 VHF (emergência) e fiscalização náutica.",
            "SCEN Trecho 2 — Atendimento de segurança da navegação, inspeção naval e emergências no Lago Paranoá.",
            {"type": "Point", "coordinates": [-47.8618, -15.7892]},
        ),
        make_feature(
            "cbmdf-busca-salvamento",
            "CBMDF — Busca e Salvamento Náutico (193)",
            "navegacao",
            "info",
            None,
            "Emergência imediata: ligue 193 (Corpo de Bombeiros Militar do DF).",
            "Grupamento de Busca e Salvamento (GBS/CBMDF) às margens do Lago Paranoá para socorro e resgate aquático.",
            {"type": "Point", "coordinates": [-47.8635, -15.7908]},
        ),
    ]
    return {"type": "FeatureCollection", "features": features}


def build_apoio_nautico() -> dict[str, Any]:
    pontos = [
        ("iate-clube-brasilia", "Iate Clube de Brasília", -47.8610, -15.7862, "info", "Marina, garagem náutica e apoio no SCEN Trecho 2."),
        ("cota-mil", "Cota Mil Iate Clube", -47.8588, -15.8145, "info", "Clube náutico com píer e rampas no SCES Trecho 2."),
        ("clube-naval", "Clube Naval de Brasília", -47.8615, -15.8172, "info", "Clube náutico e marina no SCES Trecho 2."),
        ("clube-congresso", "Clube do Congresso", -47.8485, -15.7528, "info", "Apoio náutico e rampa na margem do Lago Norte (SHIN)."),
        ("clube-engenharia", "Clube de Engenharia de Brasília", -47.8548, -15.8112, "info", "Acesso náutico no SCES Trecho 2."),
        ("aabb-brasilia", "AABB Brasília", -47.8532, -15.8085, "info", "Apoio náutico e área de embarque no SCES Trecho 2."),
        ("asbac", "ASBAC Brasília", -47.8515, -15.8065, "info", "Píer e acesso náutico no SCES Trecho 2."),
        ("minas-brasilia", "Minas Brasília Tênis Clube", -47.8585, -15.7832, "info", "Clube com acesso à orla norte (SCEN Trecho 3)."),
        ("posto-flutuante", "Posto Flutuante de Abastecimento", -47.8602, -15.7875, "atencao", "Aproximação a baixa velocidade (< 3 nós); proibido fumar ou manter motor ligado durante o abastecimento."),
        ("rampa-publica-jk", "Rampa Pública de Acesso — Orla Ponte JK", -47.8308, -15.8218, "info", "Acesso público para embarcações leves e caiaques próximo à Ponte JK."),
        ("rampa-publica-concha", "Rampa Pública de Acesso — Concha Acústica", -47.8672, -15.7858, "info", "Acesso público para náutica não motorizada junto ao Parque da Concha Acústica."),
    ]
    features = [
        make_feature(
            fid,
            nome,
            "passeio",
            alerta,
            3 if alerta == "atencao" else 5,
            "Reduzir velocidade para atracação (< 5 nós) e respeitar a faixa marginal de 300m (Zona II).",
            detalhes,
            {"type": "Point", "coordinates": [lng, lat]},
        )
        for fid, nome, lng, lat, alerta, detalhes in pontos
    ]
    return {"type": "FeatureCollection", "features": features}


def build_lazer_comercio() -> dict[str, Any]:
    pontos = [
        ("pontao-lago-sul", "Pontão do Lago Sul (Píer e Gastronomia)", -47.8712, -15.8258, "atencao", 3, "Polo gastronômico com píeres públicos e privados; tráfego intenso e banhistas próximos."),
        ("pier-21", "Complexo Pier 21", -47.8655, -15.8205, "atencao", 3, "Centro comercial e gastronômico com atracadouros no SCES Trecho 2."),
        ("orla-ponte-jk", "Orla da Ponte JK (Gastronomia e Lazer)", -47.8322, -15.8228, "atencao", 2, "Píeres e bares na cabeceira sul da Ponte JK; atenção à Zona I adjacente."),
        ("concha-acustica", "Concha Acústica de Brasília", -47.8668, -15.7862, "atencao", 2, "Espaço cultural e orla com Zona I (uso preferencial para banho) ao lado."),
        ("enseada-ermida", "Enseada da Ermida Dom Bosco (Fundeio)", -47.8115, -15.8005, "info", 5, "Área tradicional de fundeio e lazer; manter distância da faixa de 100m de banhistas (Zona I)."),
        ("enseada-garcas", "Enseada do Parque das Garças (Fundeio)", -47.8565, -15.7635, "info", 5, "Enseada abrigada no Lago Norte; respeitar a faixa de banho do Parque das Garças."),
    ]
    features = [
        make_feature(
            fid,
            nome,
            "passeio",
            alerta,
            vel,
            "Aproximação cuidadosa sem marola excessiva; respeitar distância mínima de banhistas e embarcações fundeadas.",
            detalhes,
            {"type": "Point", "coordinates": [lng, lat]},
        )
        for fid, nome, lng, lat, alerta, vel, detalhes in pontos
    ]
    return {"type": "FeatureCollection", "features": features}


def build_pesca_esportes() -> dict[str, Any]:
    pontos = [
        (
            "pesca-pilares-jk",
            "Ponto de Pesca Esportiva — Pilares da Ponte JK",
            -47.8292,
            -15.8225,
            "atencao",
            3,
            "Permitida pesca esportiva com linha/anzol fora do vão de tráfego principal. Manter luzes de fundeio/posição à noite.",
            "Estruturas dos pilares concentram tucunarés e tilápias. Atenção ao fluxo intenso de embarcações.",
        ),
        (
            "pesca-pilares-honestino",
            "Ponto de Pesca Esportiva — Pilares da Ponte Honestino Guimarães",
            -47.8574,
            -15.8208,
            "atencao",
            3,
            "Não obstruir o canal navegável sob os vãos centrais nem atrapalhar as raias de remo.",
            "Ponto tradicional de pesca embarcada próximo aos pilares da ponte.",
        ),
        (
            "pesca-vila-amaury",
            "Estruturas Submersas (Antiga Vila Amaury)",
            -47.8415,
            -15.8045,
            "info",
            None,
            "Pesca esportiva permitida na Zona III. Recomenda-se prática de pesque-e-solte.",
            "Vestígios submersos históricos da construção de Brasília que formam abrigos naturais de peixes.",
        ),
        (
            "regras-pesca-df",
            "Ficha de Regras de Pesca no DF (IBRAM / MAPA)",
            -47.8450,
            -15.8120,
            "info",
            None,
            "Licença de Pesca Amadora obrigatória (MAPA/Gov.br). Proibidos redes, tarrafas, espinhéis e pesca nas Zonas IV, V, VI, VII e VIII.",
            "Consulte o zoneamento no mapa antes de iniciar a pescaria: áreas em vermelho/âmbar são interditadas ou restritas à pesca.",
        ),
        (
            "raia-remo-sul",
            "Raia de Remo e Canoagem — Trecho Honestino ↔ Concha Acústica",
            -47.8620,
            -15.7985,
            "atencao",
            5,
            "Prioridade total às embarcações a remo e canoagem; evitar cruzar em alta velocidade ou gerar marola.",
            "Trajeto clássico de treinos matinais (5h–9h) entre os clubes do SCES e a Concha Acústica.",
        ),
        (
            "raia-remo-norte",
            "Raia de Remo e Canoagem — Trecho Concha ↔ Lago Norte",
            -47.8550,
            -15.7740,
            "atencao",
            5,
            "Atenção redobrada a canoas havaianas, skiffs e SUP no eixo norte do lago.",
            "Trecho frequente de travessias esportivas entre o SCEN e o Parque das Garças / Lago Norte.",
        ),
    ]
    features = [
        make_feature(
            fid,
            nome,
            "pesca",
            alerta,
            vel,
            regras,
            detalhes,
            {"type": "Point", "coordinates": [lng, lat]},
        )
        for fid, nome, lng, lat, alerta, vel, regras, detalhes in pontos
    ]
    return {"type": "FeatureCollection", "features": features}


def validate_coords(obj: Any, file_name: str) -> int:
    """Valida recursivamente se todas as coordenadas estão em WGS-84 dentro do Lago Paranoá."""
    count = 0
    if isinstance(obj, list):
        if len(obj) >= 2 and isinstance(obj[0], (int, float)) and isinstance(obj[1], (int, float)):
            lng, lat = obj[0], obj[1]
            if not (-47.92 <= lng <= -47.77 and -15.86 <= lat <= -15.72):
                raise ValueError(
                    f"Coordenada fora do bounding box do Lago Paranoá em {file_name}: [{lng}, {lat}]"
                )
            return 1
        for item in obj:
            count += validate_coords(item, file_name)
    return count


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    outputs = {
        "zonas_decreto.geojson": build_zonas_decreto(),
        "pontes_perigos.geojson": build_pontes_perigos(),
        "apoio_nautico.geojson": build_apoio_nautico(),
        "lazer_comercio.geojson": build_lazer_comercio(),
        "pesca_esportes.geojson": build_pesca_esportes(),
    }

    for filename, collection in outputs.items():
        coord_total = 0
        for feat in collection["features"]:
            props = feat["properties"]
            for key in ("id", "nome", "camada", "nivel_alerta", "vel_max_nos", "regras", "detalhes"):
                if key not in props:
                    raise ValueError(f"Propriedade obrigatória '{key}' ausente em {filename}")
            coord_total += validate_coords(feat["geometry"]["coordinates"], filename)

        target = DATA_DIR / filename
        target.write_text(
            json.dumps(collection, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(
            f"OK {target.name}: {len(collection['features'])} features, {coord_total} coordenadas validadas"
        )


if __name__ == "__main__":
    main()
