import * as THREE from 'three';

const zee = new THREE.Vector3(0, 0, 1);
const euler = new THREE.Euler();
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -90° about X: camera looks out the back of the phone
const DEG = Math.PI / 180;

// W3C device orientation (deg) -> world quaternion. With absolute alpha, the phone's back points at -Z (north) when alpha = 0.
export function orientationToQuat(out, alpha, beta, gamma, screenAngle) {
  euler.set(beta * DEG, alpha * DEG, -gamma * DEG, 'YXZ');
  return out.setFromEuler(euler).multiply(q1).multiply(q0.setFromAxisAngle(zee, -screenAngle * DEG));
}

export class Sensors {
  gps = null;            // { lat, lon, acc }
  gpsStatus = 'off';     // off | waiting | ok | error message
  gpsFailed = false;     // permanent failure (denied / unsupported) -> game falls back to simulated position
  ori = null;            // { alpha, beta, gamma } with alpha compass-corrected when possible
  oriStatus = 'off';     // off | waiting | compass | relative | denied | unsupported
  #offset = 0;
  #needOffset = true;
  #started = false;

  // Call directly from a click/tap handler: iOS only grants permission inside a user gesture.
  async start() {
    if (this.#started) return;
    this.#started = true;

    const DOE = window.DeviceOrientationEvent;
    if (!DOE) this.oriStatus = 'unsupported';
    else {
      if (typeof DOE.requestPermission === 'function') {
        try { if (await DOE.requestPermission() !== 'granted') this.oriStatus = 'denied'; }
        catch { this.oriStatus = 'denied'; }
      }
      if (this.oriStatus !== 'denied') {
        this.oriStatus = 'waiting';
        const absEvent = 'ondeviceorientationabsolute' in window; // Chrome/Android: true-north alpha
        addEventListener(absEvent ? 'deviceorientationabsolute' : 'deviceorientation', (e) => this.#onOrientation(e, absEvent));
      }
    }

    if (!('geolocation' in navigator)) { this.gpsStatus = 'unsupported'; this.gpsFailed = true; return; }
    this.gpsStatus = 'waiting';
    navigator.geolocation.watchPosition(
      (p) => {
        this.gps = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy };
        this.gpsStatus = 'ok';
      },
      (err) => {
        // 1 = denied: give up. 2/3 = unavailable/timeout: watchPosition keeps trying.
        this.gpsStatus = err.code === 1 ? 'denied' : (this.gps ? 'ok' : 'searching');
        if (err.code === 1) this.gpsFailed = true;
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
    );
  }

  #onOrientation(e, absEvent) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    let alpha = e.alpha;
    if (e.webkitCompassHeading != null) {
      // iOS: alpha is relative to the start pose; webkitCompassHeading is clockwise from north.
      // shortcut: offset sampled once (and on Recalibrate), so compass drift is not tracked continuously.
      if (this.#needOffset) { this.#offset = (360 - e.webkitCompassHeading) - e.alpha; this.#needOffset = false; }
      alpha += this.#offset;
      this.oriStatus = 'compass';
    } else {
      this.oriStatus = absEvent || e.absolute ? 'compass' : 'relative';
    }
    this.ori = { alpha, beta: e.beta, gamma: e.gamma };
  }

  recalibrate() { this.#needOffset = true; }

  readQuat(out) {
    if (!this.ori) return false;
    const screenAngle = screen.orientation?.angle ?? window.orientation ?? 0;
    orientationToQuat(out, this.ori.alpha, this.ori.beta, this.ori.gamma, screenAngle);
    return true;
  }
}
