import {
  AIRCRAFT,
  cruiseAltitudeFt,
  defaultAircraft,
  type Aircraft,
  type AircraftId,
} from './aircraft';
import type { Airport, Runway } from './airports';
import {
  angleDiff,
  distanceNm,
  initialBearing,
  M_PER_NM,
  norm360,
  normLon,
  sph,
  type LatLon,
} from './geodesy';
import { selectRunway } from './runways';

export type FlightPhase =
  'TAXI_OUT' | 'TAKEOFF' | 'CLIMB' | 'CRUISE' | 'DESCENT' | 'APPROACH' | 'LANDING' | 'TAXI_IN';

export interface FlightSample {
  /** Seconds since start of taxi-out. */
  t: number;
  lat: number;
  lon: number;
  /** MSL */
  altFt: number;
  gsKt: number;
  headingDeg: number;
  pitchDeg: number;
  bankDeg: number;
  vsFpm: number;
  phase: FlightPhase;
}

export interface FlightPlan {
  mode: 'PLANNED' | 'LIVE';
  samples: FlightSample[];
  blockTimeSec: number;
  distanceNm: number;
  phases: { phase: FlightPhase; startT: number; endT: number }[];
  aircraft: AircraftId;
  cruiseAltFt: number;
  departureRunway: string;
  arrivalRunway: string;
}

export class FlightPlanError extends Error {
  constructor(
    readonly code: 'SAME_AIRPORT' | 'TOO_SHORT' | 'OUT_OF_RANGE',
    message: string,
  ) {
    super(message);
  }
}

export const MIN_ROUTE_NM = 25;

const KT = M_PER_NM / 3600; // m/s per knot
const G = 9.80665;
const MAX_BANK_DEG = 25;
const STD_RATE_DEG_S = 3;
const TAXI_KT = 15;
const TAXI_TURN_DEG_S = 15;
const TCH_FT = 50;
const GLIDE_FT_PER_NM = (Math.tan((3 * Math.PI) / 180) * M_PER_NM) / 0.3048; // 3° ≈ 318 ft/nm
const INITIAL_CLIMB_AGL_FT = 1500;
const ACCEL_KT_S = 1.5;
const DECEL_KT_S = 1;
const ROLLOUT_DECEL = 2.0; // m/s²
const CRUISE_SAMPLE_SEC = 10;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, f: number) => a + (b - a) * clamp(f, 0, 1);
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
function at<T>(arr: readonly T[], i: number): T {
  const v = arr[i];
  if (v === undefined) throw new Error(`index ${i} out of bounds`);
  return v;
}
const approach = (v: number, target: number, maxStep: number) =>
  v + clamp(target - v, -maxStep, maxStep);

interface Route {
  origin: Airport;
  destination: Airport;
  aircraft: Aircraft;
  distanceNm: number;
  cruiseFt: number;
  dep: Runway;
  arr: Runway;
  /** Approach geometry: intermediate / final approach fix distance from threshold, nm. */
  ifNm: number;
  fafNm: number;
  /** Minimum taxi times (pushback/holding dwell pads short taxi paths), s. */
  taxiOutMinSec: number;
  taxiInMinSec: number;
}

function prepare(origin: Airport, destination: Airport, aircraftId?: AircraftId): Route {
  if (origin.iata === destination.iata) {
    throw new FlightPlanError('SAME_AIRPORT', 'Origin and destination are the same airport');
  }
  const dist = distanceNm(origin, destination);
  if (dist < MIN_ROUTE_NM) throw new FlightPlanError('TOO_SHORT', `Route is ${dist.toFixed(0)} nm`);
  const aircraft = aircraftId ? AIRCRAFT[aircraftId] : defaultAircraft(dist);
  if (dist > aircraft.rangeNm) {
    throw new FlightPlanError(
      'OUT_OF_RANGE',
      `${aircraft.name} range is ${aircraft.rangeNm} nm, route is ${dist.toFixed(0)} nm`,
    );
  }
  const course = initialBearing(origin, destination);
  const inbound = norm360(initialBearing(destination, origin) + 180);
  const terrainFloor =
    Math.ceil((Math.max(origin.elevationFt, destination.elevationFt) + 3000) / 1000) * 1000;
  const cruiseFt = Math.max(cruiseAltitudeFt(aircraft, dist, course), terrainFloor);
  return {
    origin,
    destination,
    aircraft,
    distanceNm: dist,
    cruiseFt,
    dep: selectRunway(origin, course, aircraft.vrKt),
    arr: selectRunway(destination, inbound, aircraft.vrKt),
    // Short hops fly compact approaches and taxi less, so a 25-min Pomodoro hop exists (DECISIONS D10).
    ifNm: clamp(dist * 0.15, 10, 20),
    fafNm: clamp(dist * 0.15, 10, 20) / 2,
    taxiOutMinSec: clamp(180 + dist * 1.2, 180, 480),
    taxiInMinSec: clamp(180 + dist * 1.2, 180, 480) / 2,
  };
}

interface Leg {
  from: LatLon;
  to: LatLon;
  len: number;
  /** Metres from `to` to the arrival threshold along the remaining legs (negative past it). */
  rest: number;
}

const leg = (from: LatLon, to: LatLon, rest: number): Leg => ({
  from,
  to,
  len: sph.dist(from, to),
  rest,
});

type Stage =
  'gate' | 'taxiOut' | 'lineup' | 'roll' | 'air' | 'flare' | 'rollout' | 'taxiIn' | 'parked';

/**
 * Time-stepped point-mass simulation: course-following lateral guidance with bank-limited turns,
 * scheduled climb, path-based descent (3:1-ish, then 3° glide), speed schedule with 250 kt below FL100.
 * The same loop drives both `buildFlightPlan` (dt = 1 s) and `estimateBlockTime` (coarse dt, no samples).
 */
function simulate(
  route: Route,
  baseDt: number,
  maxCruiseDt: number,
  record: boolean,
): { samples: FlightSample[]; blockTimeSec: number } {
  const { origin, destination, aircraft: ac, dep, arr, cruiseFt } = route;
  const IF_NM = route.ifNm;
  const FAF_NM = route.fafNm;
  let dt = baseDt;
  const samples: FlightSample[] = [];
  const descentGrad = (ac.descentFpm / (ac.cruiseTasKt / 60)) * 0.9; // ft per nm, flyable at cruise speed

  const gate = { lat: origin.lat, lon: origin.lon };
  const destGate = { lat: destination.lat, lon: destination.lon };
  const thrDep = { lat: dep.lat, lon: dep.lon };
  const thrArr = { lat: arr.lat, lon: arr.lon };
  const fafPt = sph.move(thrArr, arr.headingDegT + 180, FAF_NM * M_PER_NM);
  const ifPt = sph.move(thrArr, arr.headingDegT + 180, IF_NM * M_PER_NM);

  const legs: Leg[] = [
    leg(thrDep, sph.move(thrDep, dep.headingDegT, 30 * M_PER_NM), NaN), // runway heading climb-out
    leg(thrDep, ifPt, IF_NM * M_PER_NM), // replaced at 1500 ft AGL by "direct IF" from present position
    leg(ifPt, fafPt, FAF_NM * M_PER_NM),
    leg(fafPt, thrArr, 0),
    leg(thrArr, sph.move(thrArr, arr.headingDegT, 5000), -5000),
  ];
  const FIRST_APPROACH_LEG = 2;

  const taxiOutSec = sph.dist(gate, thrDep) / (TAXI_KT * KT);
  const lineupSec =
    Math.abs(angleDiff(sph.bearing(gate, thrDep), dep.headingDegT)) / TAXI_TURN_DEG_S;
  let dwell = Math.max(0, route.taxiOutMinSec - taxiOutSec - lineupSec);

  let pos: LatLon = gate;
  let alt = origin.elevationFt;
  let gs = 0;
  let hdg = sph.dist(gate, thrDep) > 1 ? sph.bearing(gate, thrDep) : dep.headingDegT;
  let vs = 0;
  let pitch = 0;
  let bank = 0;
  let stage: Stage = 'gate';
  let legIdx = 0;
  let descending = false;
  let lastCourse = dep.headingDegT;
  let taxiInStart = 0;
  let t = 0;
  let lastPhase: FlightPhase | null = null;
  let lastRecorded = -Infinity;

  const remaining = (): number => {
    const l = at(legs, Math.min(legIdx, legs.length - 1));
    if (legIdx === 0) return sph.dist(pos, ifPt) + IF_NM * M_PER_NM;
    if (legIdx === legs.length - 1) return -sph.track(l.from, l.to, pos).at;
    return sph.dist(pos, l.to) + l.rest;
  };

  const pathAlt = (r: number): number => {
    const nm = r / M_PER_NM;
    if (nm <= 0) return arr.elevationFt;
    if (nm <= FAF_NM) return arr.elevationFt + TCH_FT + nm * GLIDE_FT_PER_NM;
    return arr.elevationFt + TCH_FT + FAF_NM * GLIDE_FT_PER_NM + (nm - FAF_NM) * descentGrad;
  };
  const pathGrad = (r: number) => (r / M_PER_NM <= FAF_NM ? GLIDE_FT_PER_NM : descentGrad);
  const above = cruiseFt - arr.elevationFt - TCH_FT;
  const todM =
    (above <= FAF_NM * GLIDE_FT_PER_NM
      ? above / GLIDE_FT_PER_NM
      : FAF_NM + (above - FAF_NM * GLIDE_FT_PER_NM) / descentGrad) * M_PER_NM;

  const speedTarget = (r: number): number => {
    const agl = alt - origin.elevationFt;
    if (!descending) {
      if (agl < 1000) return ac.vrKt + 15;
      if (alt < 10000) return Math.min(250, ac.cruiseTasKt);
      return lerp(250, ac.cruiseTasKt, (alt - 10000) / Math.max(1, cruiseFt - 10000));
    }
    const nm = r / M_PER_NM;
    const byAlt =
      alt <= 11000 ? 250 : lerp(250, ac.cruiseTasKt, (alt - 11000) / Math.max(1, cruiseFt - 11000));
    const byDist =
      nm <= 3
        ? ac.vrefKt
        : nm <= FAF_NM
          ? lerp(ac.vrefKt, 180, (nm - 3) / (FAF_NM - 3))
          : nm <= IF_NM
            ? lerp(180, 220, (nm - FAF_NM) / (IF_NM - FAF_NM))
            : Infinity;
    return Math.min(byAlt, byDist, ac.cruiseTasKt);
  };

  const steerAlongLeg = (): number => {
    let l = at(legs, legIdx);
    let tr = sph.track(l.from, l.to, pos);
    while (tr.at >= l.len && legIdx > 0 && legIdx < legs.length - 1) {
      legIdx++;
      l = at(legs, legIdx);
      tr = sph.track(l.from, l.to, pos);
    }
    if (l.len - tr.at > 200) {
      lastCourse = sph.bearing(
        sph.move(l.from, sph.bearing(l.from, l.to), Math.max(0, tr.at)),
        l.to,
      );
    }
    return norm360(lastCourse - clamp(tr.xt / 100, -45, 45));
  };

  const turnToward = (desired: number, maxRateDegS: number) => {
    const dh = clamp(angleDiff(hdg, desired), -maxRateDegS * dt, maxRateDegS * dt);
    hdg = norm360(hdg + dh);
    return dh / dt;
  };

  /** One taxi step toward `target`; slows to a crawl for sharp turns so the turn radius never traps it. Returns true on arrival. */
  const taxiStep = (target: LatLon): boolean => {
    const d = sph.dist(pos, target);
    if (d <= Math.max(TAXI_KT * KT * dt, 5)) {
      pos = target;
      return true;
    }
    const brg = sph.bearing(pos, target);
    gs = Math.abs(angleDiff(hdg, brg)) > 45 ? 3 : TAXI_KT;
    turnToward(brg, TAXI_TURN_DEG_S);
    pos = sph.move(pos, hdg, Math.min(d, gs * KT * dt));
    return false;
  };

  const phaseOf = (): FlightPhase => {
    switch (stage) {
      case 'gate':
      case 'taxiOut':
      case 'lineup':
        return 'TAXI_OUT';
      case 'roll':
        return 'TAKEOFF';
      case 'air':
        if (!descending) {
          if (alt - origin.elevationFt < 35) return 'TAKEOFF';
          return Math.abs(alt - cruiseFt) < 50 ? 'CRUISE' : 'CLIMB';
        }
        return legIdx >= FIRST_APPROACH_LEG ? 'APPROACH' : 'DESCENT';
      case 'flare':
      case 'rollout':
        return 'LANDING';
      default:
        return 'TAXI_IN';
    }
  };

  const emit = (force: boolean) => {
    if (!record) return;
    const phase = phaseOf();
    const sparse = phase === 'CRUISE' && Math.abs(bank) < 1;
    if (!force && phase === lastPhase && sparse && t - lastRecorded < CRUISE_SAMPLE_SEC) return;
    samples.push({
      t,
      lat: pos.lat,
      lon: pos.lon,
      altFt: alt,
      gsKt: gs,
      headingDeg: hdg,
      pitchDeg: pitch,
      bankDeg: bank,
      vsFpm: vs,
      phase,
    });
    lastPhase = phase;
    lastRecorded = t;
  };

  emit(true);
  const MAX_T = 30 * 3600;
  while (stage !== 'parked' && t < MAX_T) {
    let turnRate = 0;
    // Level, wings-level cruise on the en-route leg is straight: take big steps until ~2 min before TOD.
    dt = baseDt;
    if (
      stage === 'air' &&
      legIdx === 1 &&
      !descending &&
      Math.abs(alt - cruiseFt) < 1 &&
      Math.abs(bank) < 0.5
    ) {
      dt = clamp((remaining() - todM) / (gs * KT) - 120, baseDt, maxCruiseDt);
    }
    switch (stage) {
      case 'gate':
        dwell -= dt;
        if (dwell <= 0) stage = 'taxiOut';
        break;
      case 'taxiOut': {
        if (taxiStep(thrDep)) {
          gs = 0;
          stage = 'lineup';
        }
        alt = approach(alt, dep.elevationFt, 2 * dt); // apron → threshold elevation
        break;
      }
      case 'lineup':
        alt = dep.elevationFt;
        turnToward(dep.headingDegT, TAXI_TURN_DEG_S);
        if (Math.abs(angleDiff(hdg, dep.headingDegT)) < 0.01) stage = 'roll';
        break;
      case 'roll':
        gs += (ac.takeoffAccel * dt) / KT;
        if (gs >= ac.vrKt) pitch = Math.min(10, pitch + 3 * dt);
        if (pitch >= 7) stage = 'air';
        pos = sph.move(pos, hdg, gs * KT * dt);
        break;
      case 'air': {
        if (legIdx === 0 && alt - origin.elevationFt >= INITIAL_CLIMB_AGL_FT) {
          legIdx = 1;
          legs[1] = leg(pos, ifPt, IF_NM * M_PER_NM);
        }
        const desired = steerAlongLeg();
        const maxRate = Math.min(
          STD_RATE_DEG_S,
          deg((G * Math.tan(rad(MAX_BANK_DEG))) / Math.max(gs * KT, 30)),
        );
        turnRate = turnToward(desired, maxRate);
        const r = remaining();
        gs = approach(gs, speedTarget(r), (gs < speedTarget(r) ? ACCEL_KT_S : DECEL_KT_S) * dt);
        if (alt < 10000) gs = Math.min(gs, 250);

        if (!descending && alt - origin.elevationFt > INITIAL_CLIMB_AGL_FT && pathAlt(r) <= alt)
          descending = true;
        let vsTarget: number;
        if (!descending) {
          const sched = lerp(ac.climbFpm[0], ac.climbFpm[1], alt / cruiseFt);
          vsTarget = clamp(((cruiseFt - alt) / 20) * 60, 0, sched);
        } else {
          const pathVs = (-pathGrad(r) * gs) / 60;
          vsTarget = clamp(pathVs + ((pathAlt(r) - alt) / 10) * 60, -ac.descentFpm, 0);
        }
        vs = approach(vs, vsTarget, 500 * dt);
        alt += (vs * dt) / 60;
        if (descending) alt = Math.max(alt, arr.elevationFt);
        pos = sph.move(pos, hdg, gs * KT * dt);
        if (descending && legIdx >= legs.length - 2 && alt - arr.elevationFt <= 30) stage = 'flare';
        break;
      }
      case 'flare': {
        turnRate = turnToward(steerAlongLeg(), STD_RATE_DEG_S);
        gs = approach(gs, ac.vrefKt - 5, DECEL_KT_S * dt);
        vs = approach(vs, -150, 300 * dt);
        alt += (vs * dt) / 60;
        pos = sph.move(pos, hdg, gs * KT * dt);
        if (alt <= arr.elevationFt) {
          alt = arr.elevationFt;
          vs = 0;
          stage = 'rollout';
        }
        break;
      }
      case 'rollout':
        turnRate = turnToward(steerAlongLeg(), STD_RATE_DEG_S);
        gs = Math.max(TAXI_KT, gs - (ROLLOUT_DECEL * dt) / KT);
        pos = sph.move(pos, hdg, gs * KT * dt);
        if (gs <= TAXI_KT + 5) {
          stage = 'taxiIn';
          taxiInStart = t;
        }
        break;
      case 'taxiIn': {
        if (taxiStep(destGate)) {
          gs = 0;
          if (t - taxiInStart >= route.taxiInMinSec) stage = 'parked';
        }
        alt = approach(alt, destination.elevationFt, 2 * dt); // threshold → apron elevation
        if (stage === 'parked') alt = destination.elevationFt;
        break;
      }
    }

    const airborne = stage === 'air' || stage === 'flare';
    if (airborne) {
      const bankTarget = clamp(
        deg(Math.atan((gs * KT * rad(turnRate)) / G)),
        -MAX_BANK_DEG,
        MAX_BANK_DEG,
      );
      bank = approach(bank, bankTarget, 5 * dt);
      const fpa = deg(Math.atan2((vs * 0.3048) / 60, Math.max(gs * KT, 1)));
      const aoa = lerp(6, 2, (gs - ac.vrefKt) / (300 - ac.vrefKt));
      pitch = approach(pitch, fpa + aoa + (stage === 'flare' ? 2 : 0), 2 * dt);
    } else {
      bank = approach(bank, 0, 5 * dt);
      if (stage !== 'roll') pitch = approach(pitch, 0, 2 * dt);
      if (stage !== 'air') vs = stage === 'roll' ? 0 : vs;
    }
    t += dt;
    emit(stage === 'parked');
  }

  return { samples, blockTimeSec: t };
}

function phasesOf(samples: FlightSample[]): FlightPlan['phases'] {
  const out: FlightPlan['phases'] = [];
  for (const s of samples) {
    const last = out[out.length - 1];
    if (last && last.phase === s.phase) last.endT = s.t;
    else {
      if (last) last.endT = s.t;
      out.push({ phase: s.phase, startT: s.t, endT: s.t });
    }
  }
  return out;
}

export function buildFlightPlan(
  origin: Airport,
  destination: Airport,
  aircraft?: AircraftId,
): FlightPlan {
  const route = prepare(origin, destination, aircraft);
  const { samples, blockTimeSec } = simulate(route, 1, CRUISE_SAMPLE_SEC, true);
  return {
    mode: 'PLANNED',
    samples,
    blockTimeSec,
    distanceNm: route.distanceNm,
    phases: phasesOf(samples),
    aircraft: route.aircraft.id,
    cruiseAltFt: route.cruiseFt,
    departureRunway: route.dep.ident,
    arrivalRunway: route.arr.ident,
  };
}

/** Fast block-time estimate for ticket lists: same model at a coarse step, no samples kept. */
export function estimateBlockTime(
  origin: Airport,
  destination: Airport,
  aircraft?: AircraftId,
): number {
  return simulate(prepare(origin, destination, aircraft), 4, 120, false).blockTimeSec;
}

/** Interpolated state at plan time `t` (clamped to the plan). */
export function sampleAt(plan: FlightPlan, t: number): FlightSample {
  const s = plan.samples;
  const first = s[0];
  const last = s[s.length - 1];
  if (!first || !last) throw new Error('empty flight plan');
  if (t <= first.t) return first;
  if (t >= last.t) return last;
  let lo = 0;
  let hi = s.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (at(s, mid).t <= t) lo = mid;
    else hi = mid;
  }
  const a = at(s, lo);
  const b = at(s, hi);
  const f = (t - a.t) / (b.t - a.t);
  const mix = (x: number, y: number) => x + (y - x) * f;
  const mixAngle = (x: number, y: number) => norm360(x + angleDiff(x, y) * f);
  return {
    t,
    lat: mix(a.lat, b.lat),
    lon: normLon(a.lon + angleDiff(a.lon, b.lon) * f),
    altFt: mix(a.altFt, b.altFt),
    gsKt: mix(a.gsKt, b.gsKt),
    headingDeg: mixAngle(a.headingDeg, b.headingDeg),
    pitchDeg: mix(a.pitchDeg, b.pitchDeg),
    bankDeg: mix(a.bankDeg, b.bankDeg),
    vsFpm: mix(a.vsFpm, b.vsFpm),
    phase: a.phase,
  };
}
