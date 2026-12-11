// Run: node src/geo.test.mjs
import assert from 'node:assert/strict';
import { toLocal, fromLocal, bearingOf, cardinal } from './geo.js';

const lat0 = 48.8566, lon0 = 2.3522;
const p = toLocal(lat0 + 0.001, lon0 + 0.001, lat0, lon0);
assert.ok(p.z < 0 && p.x > 0, 'north-east of origin is -Z / +X');
assert.ok(Math.abs(p.z + 111.19) < 0.1, `0.001° lat ≈ 111 m, got ${p.z}`);
const back = fromLocal(p.x, p.z, lat0, lon0);
assert.ok(Math.abs(back.lat - (lat0 + 0.001)) < 1e-9 && Math.abs(back.lon - (lon0 + 0.001)) < 1e-9, 'round trip');

assert.equal(Math.round(bearingOf(0, -1)), 0);
assert.equal(Math.round(bearingOf(1, 0)), 90);
assert.equal(Math.round(bearingOf(0, 1)), 180);
assert.equal(Math.round(bearingOf(-1, 0)), 270);
assert.equal(cardinal(359), 'N');
assert.equal(cardinal(225), 'SW');
console.log('geo ok');
