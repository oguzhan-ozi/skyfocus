// Approximate performance for a calm, no-wind, ISA day. Sources: manufacturer Airport Planning
// documents (A320/A321/787/737 "Aircraft Characteristics for Airport Planning"), ATR 72-600
// brochure, and EUROCONTROL Aircraft Performance Database (contentzone.eurocontrol.int/aircraftperformance).
// Values are rounded typical figures, not certified data.

export type AircraftId = 'ATR72' | 'A320N' | 'B738' | 'A321N' | 'B789';

export interface Aircraft {
  id: AircraftId;
  name: string;
  cruiseTasKt: number;
  /** Typical cruise level band, feet. */
  minCruiseFt: number;
  maxCruiseFt: number;
  /** Climb rate at sea level → at top of climb, fpm. */
  climbFpm: [number, number];
  /** Maximum planned descent rate, fpm. */
  descentFpm: number;
  vrKt: number;
  vrefKt: number;
  rangeNm: number;
  /** Takeoff roll acceleration, m/s². */
  takeoffAccel: number;
}

export const AIRCRAFT: Record<AircraftId, Aircraft> = {
  ATR72: {
    id: 'ATR72',
    name: 'ATR 72',
    cruiseTasKt: 275,
    minCruiseFt: 17000,
    maxCruiseFt: 25000,
    climbFpm: [1500, 1000],
    descentFpm: 1500,
    vrKt: 110,
    vrefKt: 110,
    rangeNm: 800,
    takeoffAccel: 1.5,
  },
  A320N: {
    id: 'A320N',
    name: 'Airbus A320neo',
    cruiseTasKt: 450,
    minCruiseFt: 35000,
    maxCruiseFt: 37000,
    climbFpm: [2500, 1000],
    descentFpm: 2500,
    vrKt: 145,
    vrefKt: 135,
    rangeNm: 3400,
    takeoffAccel: 2.0,
  },
  B738: {
    id: 'B738',
    name: 'Boeing 737-800',
    cruiseTasKt: 453,
    minCruiseFt: 35000,
    maxCruiseFt: 37000,
    climbFpm: [2500, 1000],
    descentFpm: 2500,
    vrKt: 150,
    vrefKt: 140,
    rangeNm: 2900,
    takeoffAccel: 2.0,
  },
  A321N: {
    id: 'A321N',
    name: 'Airbus A321neo',
    cruiseTasKt: 450,
    minCruiseFt: 35000,
    maxCruiseFt: 35000,
    climbFpm: [2300, 1000],
    descentFpm: 2500,
    vrKt: 155,
    vrefKt: 140,
    rangeNm: 3500,
    takeoffAccel: 1.9,
  },
  B789: {
    id: 'B789',
    name: 'Boeing 787-9',
    cruiseTasKt: 490,
    minCruiseFt: 39000,
    maxCruiseFt: 41000,
    climbFpm: [2500, 1000],
    descentFpm: 2500,
    vrKt: 160,
    vrefKt: 145,
    rangeNm: 7500,
    takeoffAccel: 1.8,
  },
};

/** Default type by great-circle distance; always within range. */
export function defaultAircraft(distanceNm: number): Aircraft {
  if (distanceNm < 150) return AIRCRAFT.ATR72;
  if (distanceNm < 2500) return AIRCRAFT.A320N;
  if (distanceNm < 3300) return AIRCRAFT.A321N;
  return AIRCRAFT.B789;
}

/**
 * Cruise altitude: type's typical band, capped by distance (≈ 130 ft per nm, so short hops stay low)
 * and rounded down to the semicircular rule — eastbound odd thousands, westbound even.
 */
export function cruiseAltitudeFt(
  aircraft: Aircraft,
  distanceNm: number,
  courseDeg: number,
): number {
  const cap = Math.min(aircraft.maxCruiseFt, Math.max(4000, distanceNm * 130));
  const eastbound = courseDeg < 180;
  let thousands = Math.floor(cap / 1000);
  if (thousands % 2 === (eastbound ? 0 : 1)) thousands -= 1;
  return Math.max(3000, thousands * 1000);
}
