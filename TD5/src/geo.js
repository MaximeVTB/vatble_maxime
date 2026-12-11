// World frame: 1 unit = 1 m, +X = east, -Z = north, +Y = up. Origin = first GPS fix.
const R = 6371000;
const RAD = Math.PI / 180;

// shortcut: equirectangular projection, fine within a few km of the origin; use a proper ENU transform for larger areas.
export function toLocal(lat, lon, lat0, lon0) {
  return {
    x: (lon - lon0) * RAD * R * Math.cos(lat0 * RAD),
    z: -(lat - lat0) * RAD * R,
  };
}

export function fromLocal(x, z, lat0, lon0) {
  return {
    lat: lat0 + -z / R / RAD,
    lon: lon0 + x / (R * Math.cos(lat0 * RAD)) / RAD,
  };
}

// Compass bearing (0 = north, 90 = east) of a world-space XZ direction.
export const bearingOf = (dx, dz) => ((Math.atan2(dx, -dz) / RAD) + 360) % 360;

export const cardinal = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];
