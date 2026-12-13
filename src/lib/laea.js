// Projection ETRS89-LAEA (EPSG:3035), celle des données carroyées de l'INSEE, et son inverse.
// Formules de Snyder pour l'ellipsoïde GRS80, aspect oblique (centre 52° N, 10° E).
const A = 6378137, E2 = 0.0066943800229, E = Math.sqrt(E2);
const R = Math.PI / 180, PHI0 = 52 * R, LAM0 = 10 * R, FE = 4321000, FN = 3210000;
const q = phi => { const s = Math.sin(phi); return (1 - E2) * (s / (1 - E2 * s * s) - Math.log((1 - E * s) / (1 + E * s)) / (2 * E)); };
const QP = q(Math.PI / 2), Q0 = q(PHI0), B0 = Math.asin(Q0 / QP);
const RQ = A * Math.sqrt(QP / 2);
const D = (A * Math.cos(PHI0) / Math.sqrt(1 - E2 * Math.sin(PHI0) ** 2)) / (RQ * Math.cos(B0));

/** (x, y) en mètres EPSG:3035 -> [longitude, latitude] en degrés */
export function laeaInverse(x, y) {
  const X = x - FE, Y = y - FN;
  const rho = Math.hypot(X / D, D * Y);
  if (rho === 0) return [LAM0 / R, PHI0 / R];
  const ce = 2 * Math.asin(rho / (2 * RQ));
  const beta = Math.asin(Math.cos(ce) * Math.sin(B0) + (D * Y * Math.sin(ce) * Math.cos(B0)) / rho);
  const lam = LAM0 + Math.atan2(X * Math.sin(ce), D * rho * Math.cos(B0) * Math.cos(ce) - D * D * Y * Math.sin(B0) * Math.sin(ce));
  const e4 = E2 * E2, e6 = e4 * E2;
  const phi = beta + (E2 / 3 + (31 * e4) / 180 + (517 * e6) / 5040) * Math.sin(2 * beta) + ((23 * e4) / 360 + (251 * e6) / 3780) * Math.sin(4 * beta) + ((761 * e6) / 45360) * Math.sin(6 * beta);
  return [lam / R, phi / R];
}
