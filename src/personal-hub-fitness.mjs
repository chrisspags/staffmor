import { InputError } from './validate.mjs';

export const FITNESS_SOURCES = Object.freeze([
  { id: 'apple_health', label: 'Apple Health' },
  { id: 'fitnessapp', label: 'fitnessapp' },
  { id: 'strava', label: 'Strava' },
  { id: 'garmin', label: 'Garmin' },
  { id: 'whoop', label: 'Whoop' },
  { id: 'oura', label: 'Oura' },
  { id: 'hevy', label: 'Hevy' },
  { id: 'strong', label: 'Strong' },
  { id: 'peloton', label: 'Peloton' },
  { id: 'manual', label: 'Manual' },
  { id: 'other', label: 'Other app' },
]);

const SOURCE_LABEL_MAP = new Map(FITNESS_SOURCES.map((s) => [s.id, s.label]));
export const WORKOUT_KINDS = Object.freeze([
  'strength',
  'cardio',
  'run',
  'walk',
  'ride',
  'swim',
  'mobility',
  'hiit',
  'sport',
  'workout',
]);
const KIND_SET = new Set(WORKOUT_KINDS);
const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeFitnessSource(raw, fallback = 'other') {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
  if (!s) return fallback;
  if (s.includes('apple') || s.includes('healthkit') || s === 'health' || s.includes('watch') || s.includes('shortcut')) {
    return 'apple_health';
  }
  if (s.includes('fitnessapp') || s.includes('range')) return 'fitnessapp';
  if (s.includes('strava')) return 'strava';
  if (s.includes('garmin')) return 'garmin';
  if (s.includes('whoop')) return 'whoop';
  if (s.includes('oura')) return 'oura';
  if (s.includes('hevy')) return 'hevy';
  if (s.includes('strong')) return 'strong';
  if (s.includes('peloton')) return 'peloton';
  if (s === 'manual' || s === 'owner' || s === 'user') return 'manual';
  return SOURCE_LABEL_MAP.has(s) ? s : fallback;
}

export function fitnessSourceLabel(id) {
  return SOURCE_LABEL_MAP.get(id) || 'Other app';
}

export function normalizeWorkoutKind(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^hkworkoutactivitytype/, '');
  if (!s) return 'workout';
  if (KIND_SET.has(s)) return s;
  if (/strength|lift|weight|barbell|dumbbell|kettlebell|core|crossfit|functional|resistance/.test(s)) return 'strength';
  if (/hiit|interval|circuit|metcon|bootcamp/.test(s)) return 'hiit';
  if (/run|jog|sprint|marathon|trail/.test(s)) return 'run';
  if (/walk|hike|ruck|stair/.test(s)) return 'walk';
  if (/cycl|bike|ride|spin|peloton/.test(s)) return 'ride';
  if (/swim|pool|lap/.test(s)) return 'swim';
  if (/yoga|stretch|mobil|pilates|flex|limber|loose|recover|mind|wind/.test(s)) return 'mobility';
  if (/row|elliptical|cardio|erg|jump|rope|aerobic/.test(s)) return 'cardio';
  if (/basketball|soccer|tennis|pickleball|jiu|bjj|martial|box|golf|sport/.test(s)) return 'sport';
  return 'workout';
}

function cleanText(raw, max = 180) {
  if (raw == null) return '';
  return String(raw).replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim().slice(0, max);
}

function optNum(val, min, max, decimals = 0) {
  if (val == null || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  if (n < min || n > max) return null;
  if (decimals === 0) return Math.round(n);
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export function normalizeIsoStamp(raw, fallbackIso = null) {
  if (raw == null || raw === '') return fallbackIso;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toISOString() : fallbackIso;
  }
  const s = String(raw).trim();
  if (!s) return fallbackIso;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T12:00:00.000Z`;
  const ah = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec(s);
  if (ah) {
    const d = new Date(`${ah[1]}T${ah[2]}${ah[3]}:${ah[4]}`);
    return Number.isFinite(d.getTime()) ? d.toISOString() : fallbackIso;
  }
  const d = new Date(s);
  return Number.isFinite(d.getTime()) ? d.toISOString() : fallbackIso;
}

export function toDayYmd(raw, fallbackDay = null) {
  if (!raw) return fallbackDay;
  const s = String(raw).trim();
  const ymd = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (ymd) return ymd[1];
  const iso = normalizeIsoStamp(s, null);
  return iso ? iso.slice(0, 10) : fallbackDay;
}

function defaultTitleForKind(kind, source) {
  const labels = {
    strength: 'Strength workout',
    cardio: 'Cardio session',
    run: 'Run',
    walk: 'Walk',
    ride: 'Cycling',
    swim: 'Swim',
    mobility: 'Mobility & stretch',
    hiit: 'HIIT session',
    sport: 'Sport session',
    workout: 'Workout',
  };
  const base = labels[kind] || 'Workout';
  return source === 'fitnessapp' ? `fitnessapp · ${base}` : base;
}

export function normalizeWorkoutInput(raw, { actor = 'owner', defaultSource = 'manual', nowMs = Date.now() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InputError('Workout payload must be a JSON object.');
  }
  const source = normalizeFitnessSource(raw.source || raw.app || raw.provider || defaultSource, defaultSource);
  const kind = normalizeWorkoutKind(raw.kind || raw.type || raw.activityType || raw.workoutActivityType || raw.category || raw.title || raw.name);
  const startedAt = normalizeIsoStamp(
    raw.startedAt || raw.startDate || raw.start || raw.date || raw.timestamp,
    new Date(nowMs).toISOString(),
  );
  let durationMin = optNum(raw.durationMin ?? raw.minutes ?? raw.mins, 1, 1440, 0);
  if (durationMin == null && raw.durationSec != null) {
    durationMin = optNum(Number(raw.durationSec) / 60, 1, 1440, 0);
  }
  if (durationMin == null && raw.duration != null) {
    const dVal = Number(raw.duration);
    if (Number.isFinite(dVal) && dVal > 0) {
      durationMin = optNum(dVal > 240 ? dVal / 60 : dVal, 1, 1440, 0);
    }
  }
  let distanceMi = optNum(raw.distanceMi ?? raw.miles, 0, 500, 2);
  if (distanceMi == null && raw.distanceKm != null) {
    distanceMi = optNum(Number(raw.distanceKm) * 0.621371, 0, 500, 2);
  }
  if (distanceMi == null && raw.distanceMeters != null) {
    distanceMi = optNum(Number(raw.distanceMeters) / 1609.344, 0, 500, 2);
  }
  const activeKcal = optNum(
    raw.activeKcal ?? raw.calories ?? raw.kcal ?? raw.activeEnergyBurned?.qty ?? raw.activeEnergy,
    0,
    10000,
    0,
  );
  const avgHrBpm = optNum(raw.avgHrBpm ?? raw.avgHr ?? raw.averageHeartRate ?? raw.heartRate, 30, 240, 0);
  const score = optNum(raw.score ?? raw.fitnessAppScore ?? raw.strain, 0, 500, 0);
  const effortRaw = String(raw.effort || raw.rpeLabel || '').trim().toLowerCase();
  const effort = ['easy', 'moderate', 'right', 'hard'].includes(effortRaw)
    ? effortRaw === 'right'
      ? 'moderate'
      : effortRaw
    : '';
  const title = cleanText(raw.title || raw.name || raw.workoutName, 160) || defaultTitleForKind(kind, source);
  const notes = cleanText(raw.notes || raw.detail || raw.summary, 600);
  const externalId =
    cleanText(raw.externalId || raw.id, 140) ||
    `${source}|${startedAt.slice(0, 16)}|${kind}|${durationMin || 0}|${title.toLowerCase().slice(0, 40)}`;
  const meta = raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta) ? raw.meta : {};
  return {
    source,
    externalId,
    title,
    kind,
    startedAt,
    durationMin,
    activeKcal,
    distanceMi,
    avgHrBpm,
    score,
    effort,
    notes,
    meta,
    updatedBy: actor === 'agent' ? 'agent' : actor === 'intake' ? 'intake' : 'owner',
  };
}

export function normalizeMetricDayInput(raw, { actor = 'owner', defaultSource = 'apple_health', nowMs = Date.now() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InputError('Daily fitness metric must be a JSON object.');
  }
  const day = toDayYmd(raw.day || raw.date || raw.timestamp, new Date(nowMs).toISOString().slice(0, 10));
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new InputError('Metric day must be YYYY-MM-DD.');
  }
  const source = normalizeFitnessSource(raw.source || raw.app || defaultSource, defaultSource);
  let weightLb = optNum(raw.weightLb ?? raw.weightLbs ?? raw.bodyWeightLb, 40, 700, 1);
  if (weightLb == null && (raw.weightKg != null || raw.bodyMassKg != null)) {
    const kg = Number(raw.weightKg ?? raw.bodyMassKg);
    if (Number.isFinite(kg) && kg > 20 && kg < 320) {
      weightLb = optNum(kg * 2.20462, 40, 700, 1);
    }
  }
  const steps = optNum(raw.steps ?? raw.stepCount, 0, 200000, 0);
  const activeKcal = optNum(raw.activeKcal ?? raw.activeEnergy ?? raw.activeCalories, 0, 15000, 0);
  const exerciseMin = optNum(raw.exerciseMin ?? raw.exerciseMinutes ?? raw.exerciseToday, 0, 1440, 0);
  const sleepHours = optNum(raw.sleepHours ?? raw.sleep ?? raw.asleepHours, 0, 24, 1);
  const hrvMs = optNum(raw.hrvMs ?? raw.hrv ?? raw.hrvNow, 5, 300, 0);
  const restingHrBpm = optNum(raw.restingHrBpm ?? raw.restingHr ?? raw.rhr ?? raw.rhrNow, 30, 150, 0);
  const vo2Max = optNum(raw.vo2Max ?? raw.vo2, 10, 95, 1);
  const readinessScore = optNum(raw.readinessScore ?? raw.fitnessAppScore ?? raw.recoveryScore ?? raw.score, 0, 500, 0);
  const notes = cleanText(raw.notes || raw.note, 300);

  const hasAny =
    steps != null ||
    activeKcal != null ||
    exerciseMin != null ||
    sleepHours != null ||
    hrvMs != null ||
    restingHrBpm != null ||
    vo2Max != null ||
    weightLb != null ||
    readinessScore != null ||
    Boolean(notes);
  if (!hasAny) return null;

  return {
    day,
    source,
    steps,
    activeKcal,
    exerciseMin,
    sleepHours,
    hrvMs,
    restingHrBpm,
    vo2Max,
    weightLb,
    readinessScore,
    notes,
    updatedBy: actor === 'agent' ? 'agent' : actor === 'intake' ? 'intake' : 'owner',
  };
}

function parseXmlAttrs(tagBody) {
  const attrs = {};
  const re = /([A-Za-z0-9_:-]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(tagBody)) !== null) {
    attrs[m[1]] = m[2];
  }
  return attrs;
}

export function parseAppleHealthXml(xmlText, { nowMs = Date.now(), windowDays = 90 } = {}) {
  const floorMs = nowMs - Math.max(7, windowDays) * DAY_MS;
  const workouts = [];
  const dayBuckets = new Map();
  const ensureDay = (day) => {
    if (!dayBuckets.has(day)) {
      dayBuckets.set(day, {
        day,
        source: 'apple_health',
        steps: 0,
        hasSteps: false,
        activeKcal: 0,
        hasActiveKcal: false,
        exerciseMin: 0,
        hasExerciseMin: false,
        sleepHours: 0,
        hasSleep: false,
        hrvVals: [],
        rhrVals: [],
        vo2Vals: [],
        weightLbVals: [],
      });
    }
    return dayBuckets.get(day);
  };

  const wRe = /<Workout\s+([^>]+?)\/?\s*>/g;
  let wm;
  while ((wm = wRe.exec(xmlText)) !== null) {
    const a = parseXmlAttrs(wm[1]);
    const startedAt = normalizeIsoStamp(a.startDate || a.creationDate, null);
    if (!startedAt) continue;
    const ms = Date.parse(startedAt);
    if (!Number.isFinite(ms) || ms < floorMs) continue;
    const rawType = a.workoutActivityType || 'Workout';
    const srcName = a.sourceName || '';
    const source = /fitnessapp/i.test(srcName) ? 'fitnessapp' : 'apple_health';
    const kind = normalizeWorkoutKind(rawType);
    const durUnit = String(a.durationUnit || 'min').toLowerCase();
    const rawDur = Number(a.duration);
    const durationMin = Number.isFinite(rawDur) && rawDur > 0 ? Math.max(1, Math.round(durUnit.startsWith('s') ? rawDur / 60 : rawDur)) : null;
    const kcal = optNum(a.totalEnergyBurned, 0, 10000, 0);
    const distUnit = String(a.totalDistanceUnit || 'mi').toLowerCase();
    const rawDist = Number(a.totalDistance);
    const distanceMi =
      Number.isFinite(rawDist) && rawDist > 0
        ? optNum(distUnit === 'km' ? rawDist * 0.621371 : distUnit === 'm' ? rawDist / 1609.344 : rawDist, 0, 500, 2)
        : null;
    const cleanType = rawType.replace(/^HKWorkoutActivityType/, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
    workouts.push(
      normalizeWorkoutInput(
        {
          source,
          kind,
          title: cleanType || defaultTitleForKind(kind, source),
          startedAt,
          durationMin,
          activeKcal: kcal,
          distanceMi,
          notes: srcName && !/apple/i.test(srcName) ? `Via ${srcName}` : '',
          externalId: `ahw|${startedAt.slice(0, 19)}|${kind}|${durationMin || 0}`,
        },
        { actor: 'intake', defaultSource: source, nowMs },
      ),
    );
  }

  const rRe = /<Record\s+([^>]+?)\/?\s*>/g;
  let rm;
  while ((rm = rRe.exec(xmlText)) !== null) {
    const a = parseXmlAttrs(rm[1]);
    const t = a.type || '';
    if (
      t !== 'HKQuantityTypeIdentifierStepCount' &&
      t !== 'HKQuantityTypeIdentifierActiveEnergyBurned' &&
      t !== 'HKQuantityTypeIdentifierAppleExerciseTime' &&
      t !== 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN' &&
      t !== 'HKQuantityTypeIdentifierRestingHeartRate' &&
      t !== 'HKQuantityTypeIdentifierVO2Max' &&
      t !== 'HKQuantityTypeIdentifierBodyMass' &&
      t !== 'HKCategoryTypeIdentifierSleepAnalysis'
    ) {
      continue;
    }
    const startIso = normalizeIsoStamp(a.startDate || a.endDate, null);
    if (!startIso) continue;
    const ms = Date.parse(startIso);
    if (!Number.isFinite(ms) || ms < floorMs) continue;
    const endIso = normalizeIsoStamp(a.endDate, startIso);
    const day = (t === 'HKCategoryTypeIdentifierSleepAnalysis' ? endIso : startIso).slice(0, 10);
    const b = ensureDay(day);
    const val = Number(a.value);

    if (t === 'HKCategoryTypeIdentifierSleepAnalysis') {
      const sv = String(a.value || '');
      if (/Asleep/i.test(sv)) {
        const hrs = (Date.parse(endIso) - Date.parse(startIso)) / 3600000;
        if (Number.isFinite(hrs) && hrs > 0 && hrs <= 16) {
          b.sleepHours += hrs;
          b.hasSleep = true;
        }
      }
      continue;
    }
    if (!Number.isFinite(val)) continue;
    if (t === 'HKQuantityTypeIdentifierStepCount') {
      b.steps += val;
      b.hasSteps = true;
    } else if (t === 'HKQuantityTypeIdentifierActiveEnergyBurned') {
      b.activeKcal += val;
      b.hasActiveKcal = true;
    } else if (t === 'HKQuantityTypeIdentifierAppleExerciseTime') {
      b.exerciseMin += val;
      b.hasExerciseMin = true;
    } else if (t === 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN') {
      b.hrvVals.push(val);
    } else if (t === 'HKQuantityTypeIdentifierRestingHeartRate') {
      b.rhrVals.push(val);
    } else if (t === 'HKQuantityTypeIdentifierVO2Max') {
      b.vo2Vals.push(val);
    } else if (t === 'HKQuantityTypeIdentifierBodyMass') {
      const unit = String(a.unit || 'lb').toLowerCase();
      b.weightLbVals.push(unit === 'kg' ? val * 2.20462 : val);
    }
  }

  const avg = (arr) => (arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : null);
  const metrics = [];
  for (const b of dayBuckets.values()) {
    const m = normalizeMetricDayInput(
      {
        day: b.day,
        source: 'apple_health',
        steps: b.hasSteps ? Math.round(b.steps) : null,
        activeKcal: b.hasActiveKcal ? Math.round(b.activeKcal) : null,
        exerciseMin: b.hasExerciseMin ? Math.round(b.exerciseMin) : null,
        sleepHours: b.hasSleep ? Math.min(20, Math.round(b.sleepHours * 10) / 10) : null,
        hrvMs: avg(b.hrvVals),
        restingHrBpm: avg(b.rhrVals),
        vo2Max: avg(b.vo2Vals),
        weightLb: avg(b.weightLbVals),
      },
      { actor: 'intake', defaultSource: 'apple_health', nowMs },
    );
    if (m) metrics.push(m);
  }
  return { detectedFormat: 'apple_health_xml', source: 'apple_health', workouts, metrics };
}

function haversineMiles(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 3958.7613;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function parseGpxWorkout(gpxText, { defaultSource = 'other', nowMs = Date.now() } = {}) {
  const nameMatch = /<trk>[\s\S]*?<name>([^<]+)<\/name>/i.exec(gpxText) || /<name>([^<]+)<\/name>/i.exec(gpxText);
  const typeMatch = /<type>([^<]+)<\/type>/i.exec(gpxText);
  const title = cleanText(nameMatch?.[1] || typeMatch?.[1] || 'GPS Workout', 160);
  const kind = normalizeWorkoutKind(typeMatch?.[1] || title);
  const pts = [];
  const ptRe = /<trkpt[^>]*lat="([+-]?[0-9.]+)"[^>]*lon="([+-]?[0-9.]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi;
  let m;
  while ((m = ptRe.exec(gpxText)) !== null) {
    const tMatch = /<time>([^<]+)<\/time>/i.exec(m[3]);
    pts.push({
      lat: Number(m[1]),
      lon: Number(m[2]),
      ms: tMatch ? Date.parse(tMatch[1].trim()) : NaN,
    });
  }
  let dist = 0;
  for (let i = 1; i < pts.length; i += 1) {
    dist += haversineMiles(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
  }
  const validTimes = pts.map((p) => p.ms).filter(Number.isFinite);
  const startMs = validTimes.length ? validTimes[0] : nowMs;
  const endMs = validTimes.length > 1 ? validTimes[validTimes.length - 1] : startMs;
  const durationMin = endMs > startMs ? Math.max(1, Math.round((endMs - startMs) / 60000)) : null;
  const w = normalizeWorkoutInput(
    {
      source: defaultSource,
      kind,
      title,
      startedAt: new Date(startMs).toISOString(),
      durationMin,
      distanceMi: dist > 0.01 ? Math.round(dist * 100) / 100 : null,
      externalId: `gpx|${new Date(startMs).toISOString().slice(0, 19)}|${title.toLowerCase().slice(0, 32)}`,
    },
    { actor: 'intake', defaultSource, nowMs },
  );
  return { detectedFormat: 'gpx', source: w.source, workouts: [w], metrics: [] };
}

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQ = !inQ;
      }
    } else if (ch === ',' && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseFitnessCsv(csvText, { defaultSource = 'other', nowMs = Date.now() } = {}) {
  const lines = csvText
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new InputError('CSV must include a header row and at least one data row.');
  }
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const col = (...names) => headers.findIndex((h) => names.some((n) => h === n || h.includes(n)));

  const iDate = col('date', 'start_time', 'started_at', 'start_date', 'day', 'timestamp');
  const iTitle = col('title', 'workout_title', 'workout_name', 'activity_name', 'name', 'exercise');
  const iType = col('type', 'activity_type', 'workout_type', 'kind', 'sport');
  const iSource = col('source', 'app', 'provider');
  const iDur = col('duration_min', 'minutes', 'mins', 'duration', 'elapsed_time', 'moving_time');
  const iKcal = col('active_kcal', 'calories', 'kcal', 'energy');
  const iDist = col('distance_mi', 'miles', 'distance_km', 'distance');
  const iHr = col('avg_hr', 'average_heart_rate', 'heart_rate', 'bpm');
  const iScore = col('score', 'fitness_app_score', 'strain', 'readiness');
  const iSteps = col('steps', 'step_count');
  const iSleep = col('sleep_hours', 'sleep');
  const iHrv = col('hrv', 'hrv_ms');
  const iRhr = col('rhr', 'resting_hr', 'resting_heart_rate');
  const iWeight = col('weight_lb', 'weight', 'body_mass');
  const iNotes = col('notes', 'note', 'description', 'comments');

  const workouts = [];
  const metrics = [];
  const seenWorkouts = new Set();

  for (let r = 1; r < lines.length && r <= 500; r += 1) {
    const cells = splitCsvLine(lines[r]);
    const get = (idx) => (idx >= 0 && idx < cells.length ? cells[idx] : '');
    const rowSrc = normalizeFitnessSource(get(iSource) || defaultSource, defaultSource);
    const rawDate = get(iDate);
    if (!rawDate) continue;

    const m = normalizeMetricDayInput(
      {
        day: rawDate,
        source: rowSrc,
        steps: get(iSteps),
        sleepHours: get(iSleep),
        hrvMs: get(iHrv),
        restingHrBpm: get(iRhr),
        weightLb: get(iWeight),
        activeKcal: iTitle < 0 && iType < 0 ? get(iKcal) : null,
        exerciseMin: iTitle < 0 && iType < 0 ? get(iDur) : null,
        readinessScore: iTitle < 0 && iType < 0 ? get(iScore) : null,
      },
      { actor: 'intake', defaultSource: rowSrc, nowMs },
    );
    if (m) metrics.push(m);

    const titleVal = get(iTitle);
    const typeVal = get(iType);
    const durVal = get(iDur);
    if (titleVal || typeVal || (durVal && !m)) {
      const distHeader = iDist >= 0 ? headers[iDist] : '';
      const rawDist = get(iDist);
      const w = normalizeWorkoutInput(
        {
          source: rowSrc,
          title: titleVal || typeVal,
          kind: typeVal || titleVal,
          startedAt: rawDate,
          durationMin: durVal,
          activeKcal: get(iKcal),
          ...(distHeader.includes('km') ? { distanceKm: rawDist } : { distanceMi: rawDist }),
          avgHrBpm: get(iHr),
          score: get(iScore),
          notes: get(iNotes),
        },
        { actor: 'intake', defaultSource: rowSrc, nowMs },
      );
      if (!seenWorkouts.has(w.externalId)) {
        seenWorkouts.add(w.externalId);
        workouts.push(w);
      }
    }
  }
  return { detectedFormat: 'csv', source: defaultSource, workouts, metrics };
}

function parseHealthAutoExportJson(obj, { defaultSource = 'apple_health', nowMs = Date.now() } = {}) {
  const data = obj.data || obj;
  const workouts = [];
  const dayMap = new Map();
  const ensureDay = (day) => {
    if (!dayMap.has(day)) dayMap.set(day, { day, source: 'apple_health' });
    return dayMap.get(day);
  };

  if (Array.isArray(data.workouts)) {
    for (const w of data.workouts) {
      if (!w || typeof w !== 'object') continue;
      const kcal = typeof w.activeEnergyBurned === 'object' ? w.activeEnergyBurned?.qty : w.activeEnergyBurned ?? w.activeKcal;
      const dist = typeof w.distance === 'object' ? w.distance?.qty : w.distance;
      const distUnit = typeof w.distance === 'object' ? String(w.distance?.units || 'mi').toLowerCase() : 'mi';
      const hr =
        Array.isArray(w.heartRateData) && w.heartRateData.length
          ? w.heartRateData.reduce((s, p) => s + Number(p.Avg ?? p.qty ?? 0), 0) / w.heartRateData.length
          : w.avgHeartRate?.qty ?? w.avgHrBpm;
      workouts.push(
        normalizeWorkoutInput(
          {
            source: normalizeFitnessSource(w.source || defaultSource, 'apple_health'),
            title: w.name || w.workoutActivityType || 'Workout',
            kind: w.name || w.workoutActivityType,
            startedAt: w.start || w.startDate || w.date,
            duration: w.duration,
            activeKcal: kcal,
            ...(distUnit.includes('km') ? { distanceKm: dist } : { distanceMi: dist }),
            avgHrBpm: hr,
            externalId: w.id || undefined,
          },
          { actor: 'intake', defaultSource: 'apple_health', nowMs },
        ),
      );
    }
  }

  if (Array.isArray(data.metrics)) {
    for (const metric of data.metrics) {
      if (!metric || typeof metric !== 'object' || !Array.isArray(metric.data)) continue;
      const mName = String(metric.name || '').toLowerCase();
      const units = String(metric.units || '').toLowerCase();
      for (const pt of metric.data) {
        if (!pt || typeof pt !== 'object') continue;
        const day = toDayYmd(pt.date || pt.start || pt.day, null);
        if (!day) continue;
        const d = ensureDay(day);
        const val = pt.qty ?? pt.avg ?? pt.asleep ?? pt.value;
        if (val == null || !Number.isFinite(Number(val))) continue;
        const n = Number(val);
        if (mName.includes('step')) d.steps = Math.round((d.steps || 0) + n);
        else if (mName.includes('active_energy') || mName.includes('active_cal')) d.activeKcal = Math.round((d.activeKcal || 0) + n);
        else if (mName.includes('exercise_time') || mName.includes('exercise_min')) d.exerciseMin = Math.round((d.exerciseMin || 0) + n);
        else if (mName.includes('sleep')) d.sleepHours = Math.round((n > 24 ? n / 60 : n) * 10) / 10;
        else if (mName.includes('variability') || mName.includes('hrv')) d.hrvMs = Math.round(n);
        else if (mName.includes('resting_heart') || mName === 'rhr') d.restingHrBpm = Math.round(n);
        else if (mName.includes('vo2')) d.vo2Max = Math.round(n * 10) / 10;
        else if (mName.includes('weight') || mName.includes('body_mass')) {
          d.weightLb = units.includes('kg') ? Math.round(n * 2.20462 * 10) / 10 : Math.round(n * 10) / 10;
        }
      }
    }
  }

  const metrics = [];
  for (const rawDay of dayMap.values()) {
    const m = normalizeMetricDayInput(rawDay, { actor: 'intake', defaultSource: 'apple_health', nowMs });
    if (m) metrics.push(m);
  }
  return { detectedFormat: 'health_auto_export', source: 'apple_health', workouts, metrics };
}

function parseFitnessAppHealthJson(obj, { nowMs = Date.now() } = {}) {
  const workouts = [];
  const metrics = [];
  const todayDay = new Date(nowMs).toISOString().slice(0, 10);

  if (Array.isArray(obj.log)) {
    for (const entry of obj.log.slice(0, 60)) {
      if (!entry || typeof entry !== 'object') continue;
      const mins = optNum(entry.mins ?? entry.durationMin, 1, 1440, 0);
      const agoMin = Number(entry.ago ?? entry.endedAgo ?? 0);
      const startedAt = new Date(nowMs - (Number.isFinite(agoMin) ? agoMin * 60000 : 0) - (mins || 0) * 60000).toISOString();
      const src = entry.fitnessapp ? 'fitnessapp' : 'apple_health';
      workouts.push(
        normalizeWorkoutInput(
          {
            source: src,
            kind: entry.kind || 'workout',
            title: entry.title || defaultTitleForKind(normalizeWorkoutKind(entry.kind), src),
            startedAt,
            durationMin: mins,
            score: entry.score ?? entry.pts,
            effort: entry.effort,
          },
          { actor: 'intake', defaultSource: src, nowMs },
        ),
      );
    }
  }
  if (Array.isArray(obj.sessions)) {
    for (const s of obj.sessions.slice(0, 60)) {
      if (!s || typeof s !== 'object') continue;
      workouts.push(normalizeWorkoutInput({ source: 'fitnessapp', ...s }, { actor: 'intake', defaultSource: 'fitnessapp', nowMs }));
    }
  }
  if (Array.isArray(obj.workouts)) {
    for (const w of obj.workouts.slice(0, 250)) {
      if (!w || typeof w !== 'object') continue;
      workouts.push(normalizeWorkoutInput({ source: 'fitnessapp', ...w }, { actor: 'intake', defaultSource: 'fitnessapp', nowMs }));
    }
  }
  if (
    !workouts.length &&
    (obj.title || obj.workoutName || obj.kind || obj.workoutActivityType || obj.durationMin || obj.mins)
  ) {
    workouts.push(normalizeWorkoutInput({ source: 'fitnessapp', ...obj }, { actor: 'intake', defaultSource: 'fitnessapp', nowMs }));
  }

  if (Array.isArray(obj.metrics)) {
    for (const d of obj.metrics.slice(0, 180)) {
      if (!d || typeof d !== 'object') continue;
      const m = normalizeMetricDayInput({ source: 'fitnessapp', ...d }, { actor: 'intake', defaultSource: 'fitnessapp', nowMs });
      if (m) metrics.push(m);
    }
  }

  const v = obj.vitals && typeof obj.vitals === 'object' ? obj.vitals : {};
  const r = obj.ready && typeof obj.ready === 'object' ? obj.ready : {};
  const todayMetric = normalizeMetricDayInput(
    {
      day: obj.day || obj.date || todayDay,
      source: 'fitnessapp',
      exerciseMin: obj.exerciseToday ?? obj.exerciseMin,
      activeKcal: obj.activeKcal ?? obj.activeEnergy ?? obj.activeCalories,
      steps: Array.isArray(v.steps) ? v.steps[0] : v.steps ?? obj.steps,
      sleepHours: r.sleepLast ?? v.sleep ?? obj.sleepHours,
      hrvMs: r.hrvNow ?? (Array.isArray(v.hrv) ? v.hrv[0] : v.hrv) ?? obj.hrvMs ?? obj.hrv,
      restingHrBpm: r.rhrNow ?? (Array.isArray(v.rhr) ? v.rhr[0] : v.rhr) ?? obj.restingHrBpm ?? obj.rhr,
      vo2Max: (Array.isArray(v.vo2) ? v.vo2[0] : v.vo2) ?? obj.vo2Max,
      weightKg: Array.isArray(v.weight) ? v.weight[0] : v.weightKg,
      weightLb: obj.weightLb,
      readinessScore: obj.fitnessAppScore ?? obj.score,
    },
    { actor: 'intake', defaultSource: 'fitnessapp', nowMs },
  );
  if (todayMetric) metrics.push(todayMetric);

  if (Array.isArray(obj.dailyMins)) {
    for (let i = 0; i < Math.min(28, obj.dailyMins.length); i += 1) {
      const mins = optNum(obj.dailyMins[i], 0, 1440, 0);
      if (mins == null) continue;
      const d = new Date(nowMs - (i + 1) * DAY_MS).toISOString().slice(0, 10);
      const m = normalizeMetricDayInput({ day: d, source: 'fitnessapp', exerciseMin: mins }, { actor: 'intake', defaultSource: 'fitnessapp', nowMs });
      if (m) metrics.push(m);
    }
  }
  return { detectedFormat: 'fitness_app_json', source: 'fitnessapp', workouts, metrics };
}

export function parseFitnessIntake(rawPayload, { format = 'auto', defaultSource = 'apple_health', nowMs = Date.now(), windowDays = 90 } = {}) {
  const cleanDefault = normalizeFitnessSource(defaultSource, 'apple_health');
  let obj = null;
  let text = '';

  if (typeof rawPayload === 'string') {
    text = rawPayload.trim();
    if (!text) throw new InputError('Fitness import payload is empty.');
    const lowerFmt = String(format || 'auto').toLowerCase();
    if (lowerFmt === 'apple_health_xml' || (lowerFmt === 'auto' && (text.includes('<HealthData') || text.includes('<Workout ') || text.includes('<Record ')))) {
      return parseAppleHealthXml(text, { nowMs, windowDays });
    }
    if (lowerFmt === 'gpx' || (lowerFmt === 'auto' && text.includes('<gpx'))) {
      return parseGpxWorkout(text, { defaultSource: cleanDefault, nowMs });
    }
    if (lowerFmt === 'json' || text.startsWith('{') || text.startsWith('[')) {
      try {
        obj = JSON.parse(text);
      } catch {
        throw new InputError('Could not parse fitness JSON payload.');
      }
    } else if (lowerFmt === 'csv' || (text.includes(',') && text.includes('\n'))) {
      return parseFitnessCsv(text, { defaultSource: cleanDefault, nowMs });
    } else {
      throw new InputError('Unsupported fitness import format. Upload Apple Health XML, fitnessapp/app JSON, CSV, or GPX.');
    }
  } else if (rawPayload && typeof rawPayload === 'object') {
    obj = rawPayload;
  } else {
    throw new InputError('Fitness intake requires JSON, Apple Health XML, CSV, or GPX.');
  }

  if (Array.isArray(obj)) {
    const workouts = [];
    const metrics = [];
    for (const item of obj.slice(0, 250)) {
      if (!item || typeof item !== 'object') continue;
      if ('steps' in item || 'hrvMs' in item || 'hrv' in item || 'sleepHours' in item || 'restingHrBpm' in item) {
        const m = normalizeMetricDayInput(item, { actor: 'intake', defaultSource: cleanDefault, nowMs });
        if (m) metrics.push(m);
      } else {
        workouts.push(normalizeWorkoutInput(item, { actor: 'intake', defaultSource: cleanDefault, nowMs }));
      }
    }
    return { detectedFormat: 'json_array', source: cleanDefault, workouts, metrics };
  }

  if (obj.data && typeof obj.data === 'object' && (Array.isArray(obj.data.metrics) || Array.isArray(obj.data.workouts))) {
    return parseHealthAutoExportJson(obj, { defaultSource: cleanDefault, nowMs });
  }

  if (
    normalizeFitnessSource(obj.source || obj.app, '') === 'fitnessapp' ||
    'fitnessAppScore' in obj ||
    'exerciseToday' in obj ||
    Array.isArray(obj.dailyMins) ||
    (obj.vitals && obj.ready)
  ) {
    return parseFitnessAppHealthJson(obj, { nowMs });
  }

  const src = normalizeFitnessSource(obj.source || obj.app || obj.provider || cleanDefault, cleanDefault);
  const workouts = [];
  const metrics = [];

  const rawWorkouts = Array.isArray(obj.workouts)
    ? obj.workouts
    : Array.isArray(obj.activities)
      ? obj.activities
      : Array.isArray(obj.sessions)
        ? obj.sessions
        : [];
  for (const w of rawWorkouts.slice(0, 250)) {
    if (w && typeof w === 'object') {
      workouts.push(normalizeWorkoutInput({ source: src, ...w }, { actor: 'intake', defaultSource: src, nowMs }));
    }
  }

  const rawMetrics = Array.isArray(obj.metrics)
    ? obj.metrics
    : Array.isArray(obj.days)
      ? obj.days
      : Array.isArray(obj.daily)
        ? obj.daily
        : [];
  for (const d of rawMetrics.slice(0, 180)) {
    if (d && typeof d === 'object') {
      const m = normalizeMetricDayInput({ source: src, ...d }, { actor: 'intake', defaultSource: src, nowMs });
      if (m) metrics.push(m);
    }
  }

  const topMetric = normalizeMetricDayInput(obj, { actor: 'intake', defaultSource: src, nowMs });
  if (topMetric) metrics.push(topMetric);

  if (!rawWorkouts.length && (obj.title || obj.workoutName || obj.kind || obj.workoutActivityType || obj.durationMin || obj.mins)) {
    workouts.push(normalizeWorkoutInput({ source: src, ...obj }, { actor: 'intake', defaultSource: src, nowMs }));
  }

  return {
    detectedFormat: src === 'apple_health' ? 'apple_health_json' : 'fitness_json',
    source: src,
    workouts,
    metrics,
  };
}

export function projectFitnessSnapshot({ workouts = [], metrics = [], intake = null, nowMs = Date.now() } = {}) {
  const sortedWorkouts = [...workouts].sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));
  const sortedMetrics = [...metrics].sort((a, b) => String(b.day || '').localeCompare(String(a.day || '')));
  const weekFloorMs = nowMs - 7 * DAY_MS;
  const weekFloorDay = new Date(weekFloorMs).toISOString().slice(0, 10);

  const weekWorkouts = sortedWorkouts.filter((w) => {
    const ms = Date.parse(w.startedAt);
    return Number.isFinite(ms) && ms >= weekFloorMs;
  });
  const weekMetrics = sortedMetrics.filter((m) => m.day >= weekFloorDay);

  const workoutMins = weekWorkouts.reduce((sum, w) => sum + (Number(w.durationMin) || 0), 0);
  const metricMins = weekMetrics.reduce((sum, m) => sum + (Number(m.exerciseMin) || 0), 0);
  const weekMinutes = Math.max(workoutMins, metricMins);
  const weekStrength = weekWorkouts.filter((w) => w.kind === 'strength').length;
  const weekCardioMin = weekWorkouts
    .filter((w) => ['cardio', 'run', 'ride', 'swim', 'walk', 'hiit', 'sport'].includes(w.kind))
    .reduce((sum, w) => sum + (Number(w.durationMin) || 0), 0);

  const stepDays = weekMetrics.filter((m) => m.steps != null && m.steps > 0);
  const avgSteps7d = stepDays.length
    ? Math.round(stepDays.reduce((s, m) => s + m.steps, 0) / stepDays.length)
    : null;

  const latestWith = (field) => {
    const hit = sortedMetrics.find((m) => m[field] != null);
    return hit ? hit[field] : null;
  };
  const latestScore =
    latestWith('readinessScore') ??
    sortedWorkouts.find((w) => w.score != null)?.score ??
    null;

  const srcMap = new Map();
  const touchSource = (srcId, kind, ts) => {
    const id = normalizeFitnessSource(srcId, 'other');
    if (!srcMap.has(id)) {
      srcMap.set(id, { id, label: fitnessSourceLabel(id), workouts: 0, metricDays: 0, lastSyncedAt: null });
    }
    const row = srcMap.get(id);
    if (kind === 'workout') row.workouts += 1;
    else row.metricDays += 1;
    if (ts && (!row.lastSyncedAt || String(ts) > String(row.lastSyncedAt))) row.lastSyncedAt = ts;
  };
  for (const w of sortedWorkouts) touchSource(w.source, 'workout', w.updatedAt || w.startedAt);
  for (const m of sortedMetrics) {
    const list = Array.isArray(m.sources) && m.sources.length ? m.sources : [m.source];
    for (const s of list) touchSource(s, 'metric', m.updatedAt || m.day);
  }

  return {
    summary: {
      weekMinutes,
      weekWorkouts: weekWorkouts.length,
      weekStrength,
      weekCardioMin,
      totalWorkouts: sortedWorkouts.length,
      totalMetricDays: sortedMetrics.length,
      avgSteps7d,
      latestSleepHours: latestWith('sleepHours'),
      latestHrvMs: latestWith('hrvMs'),
      latestRestingHrBpm: latestWith('restingHrBpm'),
      latestVo2Max: latestWith('vo2Max'),
      latestWeightLb: latestWith('weightLb'),
      latestScore,
    },
    workouts: sortedWorkouts.slice(0, 40).map((w) => ({
      ...w,
      sourceLabel: fitnessSourceLabel(w.source),
    })),
    metrics: sortedMetrics.slice(0, 30),
    sources: [...srcMap.values()].sort((a, b) => String(b.lastSyncedAt || '').localeCompare(String(a.lastSyncedAt || ''))),
    intake: intake
      ? {
          active: true,
          id: intake.id,
          label: intake.label || 'Fitness intake',
          token: intake.tokenPlain || null,
          path: intake.tokenPlain ? '/api/fitness-intake/' + intake.tokenPlain : null,
          createdAt: intake.createdAt,
        }
      : { active: false, id: null, label: null, token: null, path: null, createdAt: null },
  };
}
