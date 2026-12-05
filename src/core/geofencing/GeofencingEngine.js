import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';
import pointToLineDistance from '@turf/point-to-line-distance';

/**
 * @typedef {'navigation' | 'leisure' | 'fishing'} LayerMode
 *
 * @typedef {Object} ProximityAlert
 * @property {string} id
 * @property {string} label
 * @property {number} distanceMeters
 * @property {'info' | 'warning' | 'critical'} severity
 *
 * @typedef {Object} GeofenceEvaluation
 * @property {string} activeZoneName
 * @property {string | null} activeZoneCode
 * @property {number | null} speedLimitKnots
 * @property {readonly ProximityAlert[]} alerts
 * @property {number} evaluatedAt
 */

const PROXIMITY_THRESHOLD_METERS = 150;

/**
 * Motor leve de geofencing para o Decreto Distrital nº 39.555/2018.
 * Fase 1: Pipeline base usando submódulos Turf em WGS-84.
 * Fase 3: Alimentado pelos GeoJSONs finais em public/data/.
 */
export class GeofencingEngine {
  /** @type {GeoJSON.FeatureCollection | null} */
  zones = null;

  /** @type {GeoJSON.FeatureCollection | null} */
  hazards = null;

  /** @param {GeoJSON.FeatureCollection} zones */
  setZones(zones) {
    this.zones = zones;
  }

  /** @param {GeoJSON.FeatureCollection} hazards */
  setHazards(hazards) {
    this.hazards = hazards;
  }

  /**
   * @param {number} lng
   * @param {number} lat
   * @returns {GeofenceEvaluation}
   */
  evaluate(lng, lat) {
    const vesselPoint = point([lng, lat]);
    const priorityOrder = { proibido: 4, restrito: 3, atencao: 2, info: 1 };

    let bestMatch = null;
    let bestRank = 0;

    if (this.zones) {
      for (const feature of this.zones.features) {
        if (
          (feature.geometry?.type === 'Polygon' ||
            feature.geometry?.type === 'MultiPolygon') &&
          booleanPointInPolygon(vesselPoint, feature)
        ) {
          const props = feature.properties ?? {};
          const rank = priorityOrder[String(props.nivel_alerta ?? 'info')] ?? 1;
          if (!bestMatch || rank > bestRank) {
            bestMatch = props;
            bestRank = rank;
          }
        }
      }
    }

    if (bestMatch) {
      const speedRaw = bestMatch.vel_max_nos ?? bestMatch.velocidadeMaxNos;
      return {
        activeZoneName: String(bestMatch.nome ?? 'Zona Identificada'),
        activeZoneCode: bestMatch.zona_codigo
          ? String(bestMatch.zona_codigo)
          : bestMatch.codigo
            ? String(bestMatch.codigo)
            : null,
        speedLimitKnots: typeof speedRaw === 'number' ? speedRaw : null,
        alerts: this.evaluateHazards(vesselPoint),
        evaluatedAt: Date.now(),
      };
    }

    return {
      activeZoneName: this.zones ? 'Área Não Classificada' : 'Aguardando Zonas',
      activeZoneCode: null,
      speedLimitKnots: null,
      alerts: this.evaluateHazards(vesselPoint),
      evaluatedAt: Date.now(),
    };
  }

  /**
   * @param {ReturnType<typeof point>} vesselPoint
   * @returns {ProximityAlert[]}
   */
  evaluateHazards(vesselPoint) {
    if (!this.hazards) {
      return [];
    }

    /** @type {ProximityAlert[]} */
    const alerts = [];
    for (const feature of this.hazards.features) {
      if (feature.geometry?.type === 'LineString') {
        const distanceKm = pointToLineDistance(vesselPoint, feature.geometry, {
          units: 'kilometers',
        });
        const distanceMeters = Math.round(distanceKm * 1000);
        if (distanceMeters <= PROXIMITY_THRESHOLD_METERS) {
          const props = feature.properties ?? {};
          alerts.push({
            id: String(props.id ?? 'hazard'),
            label: String(props.nome ?? 'Perigo à Navegação'),
            distanceMeters,
            severity: distanceMeters <= 50 ? 'critical' : 'warning',
          });
        }
      }
    }

    return alerts;
  }
}
