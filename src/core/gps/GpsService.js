/**
 * @typedef {'inactive' | 'searching' | 'active' | 'denied' | 'unavailable' | 'error'} GpsStatus
 *
 * @typedef {Object} GpsTelemetry
 * @property {number} lng Longitude WGS-84
 * @property {number} lat Latitude WGS-84
 * @property {number | null} speedKnots Velocidade sobre o fundo (SOG) em nós
 * @property {number | null} cogDeg Rumo verdadeiro sobre o fundo (COG) em graus (0-359)
 * @property {number} accuracyM Precisão horizontal estimada em metros
 * @property {number} timestamp
 *
 * @typedef {Object} GpsState
 * @property {GpsStatus} status
 * @property {GpsTelemetry | null} telemetry
 * @property {string=} errorMessage
 *
 * @typedef {(state: GpsState) => void} GpsListener
 */

const METERS_PER_SECOND_TO_KNOTS = 1.9438444924406;

export class GpsService {
  /** @type {number | null} */
  watchId = null;

  /** @type {GpsState} */
  state = {
    status: 'inactive',
    telemetry: null,
  };

  /** @type {Set<GpsListener>} */
  listeners = new Set();

  /** @returns {GpsState} */
  getState() {
    return this.state;
  }

  /**
   * @param {GpsListener} listener
   * @returns {() => void}
   */
  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  start() {
    if (this.watchId !== null) {
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      this.updateState({
        status: 'unavailable',
        telemetry: null,
        errorMessage: 'Geolocalização não suportada neste dispositivo.',
      });
      return;
    }

    this.updateState({
      status: 'searching',
      telemetry: this.state.telemetry,
    });

    this.watchId = navigator.geolocation.watchPosition(
      (position) => this.handlePosition(position),
      (error) => this.handleError(error),
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 15000,
      }
    );
  }

  stop() {
    this.stopWatchOnly();
    this.updateState({
      status: 'inactive',
      telemetry: null,
    });
  }

  /** @param {GeolocationPosition} position */
  handlePosition(position) {
    const { longitude, latitude, speed, heading, accuracy } = position.coords;

    const speedKnots =
      typeof speed === 'number' && Number.isFinite(speed) && speed >= 0
        ? speed * METERS_PER_SECOND_TO_KNOTS
        : null;

    const cogDeg =
      typeof heading === 'number' && Number.isFinite(heading) && heading >= 0
        ? ((heading % 360) + 360) % 360
        : null;

    this.updateState({
      status: 'active',
      telemetry: {
        lng: longitude,
        lat: latitude,
        speedKnots,
        cogDeg,
        accuracyM: accuracy,
        timestamp: position.timestamp,
      },
    });
  }

  /** @param {GeolocationPositionError} error */
  handleError(error) {
    if (error.code === error.PERMISSION_DENIED) {
      this.stopWatchOnly();
      this.updateState({
        status: 'denied',
        telemetry: null,
        errorMessage: 'Permissão de GPS negada pelo usuário.',
      });
      return;
    }

    this.updateState({
      status: 'error',
      telemetry: this.state.telemetry,
      errorMessage: error.message || 'Falha ao obter sinal de GPS.',
    });
  }

  stopWatchOnly() {
    if (
      this.watchId !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  /** @param {GpsState} next */
  updateState(next) {
    this.state = next;
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}
