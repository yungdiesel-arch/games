// Live astronomical calculations for Cypress, CA (33.8169° N, 118.0373° W)
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export function getLiveSky(date = new Date(), lat = 33.8169, lon = -118.0373) {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const d = jd - 2451545.0; // days since J2000.0

  // Greenwich Mean Sidereal Time & Local Sidereal Time (radians)
  const gmstDeg = (280.46061837 + 360.98564736629 * d) % 360;
  const lstDeg = ((gmstDeg + lon) % 360 + 360) % 360;
  const lstRad = lstDeg * DEG;

  // Solar position (low-precision Meeus, accurate to ~0.01 deg)
  const g = ((357.529 + 0.98560028 * d) % 360 + 360) % 360 * DEG;
  const q = ((280.459 + 0.98564736 * d) % 360 + 360) % 360;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * DEG;
  const e = (23.439 - 0.00000036 * d) * DEG;
  const sunRa = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const sunDec = Math.asin(Math.sin(e) * Math.sin(L));

  const sunH = lstRad - sunRa;
  const latR = lat * DEG;
  const sunAlt = Math.asin(
    Math.sin(latR) * Math.sin(sunDec) + Math.cos(latR) * Math.cos(sunDec) * Math.cos(sunH)
  );
  const sunAz = Math.atan2(
    -Math.sin(sunH),
    Math.tan(sunDec) * Math.cos(latR) - Math.sin(latR) * Math.cos(sunH)
  );

  // Lunar position & phase (simplified ecliptic longitude)
  const moonL = ((218.316 + 13.176396 * d) % 360 + 360) % 360 * DEG;
  const moonM = ((134.963 + 13.064993 * d) % 360 + 360) % 360 * DEG;
  const moonF = ((93.272 + 13.229350 * d) % 360 + 360) % 360 * DEG;
  const moonLon = moonL + 6.289 * DEG * Math.sin(moonM);
  const moonLat = 5.128 * DEG * Math.sin(moonF);
  const moonRa = Math.atan2(
    Math.sin(moonLon) * Math.cos(e) - Math.tan(moonLat) * Math.sin(e),
    Math.cos(moonLon)
  );
  const moonDec = Math.asin(
    Math.sin(moonLat) * Math.cos(e) + Math.cos(moonLat) * Math.sin(e) * Math.sin(moonLon)
  );
  const moonH = lstRad - moonRa;
  const moonAlt = Math.asin(
    Math.sin(latR) * Math.sin(moonDec) + Math.cos(latR) * Math.cos(moonDec) * Math.cos(moonH)
  );
  const moonAz = Math.atan2(
    -Math.sin(moonH),
    Math.tan(moonDec) * Math.cos(latR) - Math.sin(latR) * Math.cos(moonH)
  );

  // Lunar phase angle 0..1 (0=New, 0.5=Full)
  const elongation = (((moonLon - L) * RAD) % 360 + 360) % 360;
  const phase = elongation / 360;
  const illum = Math.round(((1 - Math.cos(elongation * DEG)) / 2) * 100);
  const phaseName =
    phase < 0.04 || phase > 0.96 ? "New Moon" :
    phase < 0.22 ? "Waxing Crescent" :
    phase < 0.28 ? "First Quarter" :
    phase < 0.46 ? "Waxing Gibbous" :
    phase < 0.54 ? "Full Moon" :
    phase < 0.72 ? "Waning Gibbous" :
    phase < 0.78 ? "Last Quarter" : "Waning Crescent";

  const timeStr = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

  return {
    lstRad,
    sunAlt,
    sunAz,
    sunAltDeg: Math.round(sunAlt * RAD),
    moonAlt,
    moonAz,
    moonAltDeg: Math.round(moonAlt * RAD),
    phase,
    illum,
    phaseName,
    isNight: sunAlt * RAD < -6,
    isTwilight: sunAlt * RAD >= -6 && sunAlt * RAD < 6,
    summary: `${timeStr} · ${phaseName} (${illum}%)`,
  };
}
