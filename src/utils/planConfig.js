// Per-machine distance plan (localStorage). TBM1 ใช้ key เดิม (backward-compat + GAS sync ที่ RouteScheduleView).
// GAS per-machine = future; ตอนนี้หัวอื่น = local-only.

export const DEFAULT_PLAN_EPOCH = "2024-11"; // เดือนเริ่มสะสมแผน (project epoch)

export function distancePlanKey(machine) {
  return machine === "TBM1" ? "tbmDistancePlanConfig" : `tbmDistancePlanConfig__${machine}`;
}

// Pure: the same shape rule for a config from the snapshot as for one out of localStorage.
export function distancePlanFor(cfg) {
  const source = cfg || {};
  return { ...source, ranges: Array.isArray(source.ranges) ? source.ranges : [] };
}

// MIGRATION ONLY — no active React path reads this; the snapshot's config comes down as a prop.
export function loadDistancePlan(machine) {
  try {
    const raw = localStorage.getItem(distancePlanKey(machine));
    if (raw) return distancePlanFor(JSON.parse(raw));
  } catch (e) { /* ignore parse error */ }
  return { ranges: [] };
}

// MIGRATION ONLY — writes go through the mutation queue.
export function saveDistancePlan(machine, cfg) {
  try { localStorage.setItem(distancePlanKey(machine), JSON.stringify(cfg)); } catch (e) { /* ignore quota */ }
}

// แผนสะสม (เมตร) ตั้งแต่ fromMonth ถึง asOfMonth (รวมปลาย) ตาม ranges; clamp ด้วย totalRouteDistance เฉพาะเมื่อ > 0
export function plannedDistanceToNow(cfg, { asOfMonth, totalRouteDistance = 0, fromMonth = DEFAULT_PLAN_EPOCH } = {}) {
  const ranges = cfg && Array.isArray(cfg.ranges) ? cfg.ranges : [];
  if (ranges.length === 0 || !asOfMonth) return 0;
  let cur = fromMonth, acc = 0, loop = 0;
  while (cur <= asOfMonth && loop < 600) {
    let mPlan = 0;
    for (const r of ranges) {
      if ((!r.startMonth || cur >= r.startMonth) && (!r.endMonth || cur <= r.endMonth)) {
        mPlan = r.mode === "distance"
          ? (parseFloat(r.distancePerMonth) || 0)
          : (parseFloat(r.ringsPerDay) || 0) * (parseFloat(r.avgLength) || 1.2) * 30;
        break;
      }
    }
    acc += mPlan;
    if (totalRouteDistance > 0 && acc > totalRouteDistance) acc = totalRouteDistance;
    const [y, m] = cur.split("-"); let ny = +y, nm = +m + 1; if (nm > 12) { nm = 1; ny++; } cur = `${ny}-${String(nm).padStart(2, "0")}`; loop++;
  }
  return acc;
}

export function currentMonthBKK() {
  const nowTH = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Bangkok" }));
  return `${nowTH.getFullYear()}-${String(nowTH.getMonth() + 1).padStart(2, "0")}`;
}

// Pure, and shared by both views that show a plan config, for the same reason `distancePlanFor` and
// `routeConfigFor` are: the snapshot path and the view path must not drift.
export const DEFAULT_PLAN_CONFIG = { basePlanAcc: 0, baseActualAcc: 0, ranges: [] };

export function planConfigFor(config) {
  return { ...DEFAULT_PLAN_CONFIG, ...(config || {}), ranges: (config && config.ranges) || [] };
}

const nextDay = (ymd) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

export function planForDate(cfg, ymd) {
  for (const r of (cfg && cfg.ranges) || []) {
    if ((!r.start || ymd >= r.start) && (!r.end || ymd <= r.end)) return parseFloat(r.dailyPlan) || 0;
  }
  return 0;
}

export function planStartOf(cfg) {
  const starts = ((cfg && cfg.ranges) || []).map((r) => r.start).filter(Boolean).sort();
  return starts[0] || null;
}

// The plan line starts from where the actual line stands the day before the plan begins (or the
// day before the window when the window opens later), so plan and actual share one frame in every
// filter. A plan made mid-project (a re-baseline) has no history: before its first day it is null.
// rows: sorted { date: "YYYY-MM-DD", actualAcc, dayRings, nightRings }.
// windowStart: first day of the chosen month/range (null = from the first row).
export function withAnchoredPlanAcc(rows, cfg, windowStart = null) {
  const start = planStartOf(cfg);
  if (!start || rows.length === 0) return rows.map((r) => ({ ...r, planAcc: null }));
  const before = rows.filter((r) => r.date < start);
  const first = rows[0];
  let acc = before.length ? before[before.length - 1].actualAcc : first.actualAcc - (first.dayRings + first.nightRings);
  const from = windowStart && windowStart < first.date ? windowStart : first.date;
  let cursor = before.length ? start : (from > start ? from : start);
  return rows.map((r) => {
    if (r.date < start) return { ...r, planAcc: null };
    for (let loop = 0; cursor <= r.date && loop < 5000; loop++) { acc += planForDate(cfg, cursor); cursor = nextDay(cursor); }
    return { ...r, planAcc: Math.round(acc * 10) / 10 };
  });
}

// Planned distance up to a day, not to the end of its month: the month is spread evenly over its
// days. shortcut: rest days inside the month are not known here, use the daily ring plan if that matters.
export function plannedDistanceToDate(cfg, { asOfDate, totalRouteDistance = 0 } = {}) {
  if (!asOfDate) return 0;
  const [y, m, d] = asOfDate.split("-").map(Number);
  const month = asOfDate.slice(0, 7);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const upToPrev = plannedDistanceToNow(cfg, { asOfMonth: prev, totalRouteDistance });
  const upToThis = plannedDistanceToNow(cfg, { asOfMonth: month, totalRouteDistance });
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return upToPrev + (upToThis - upToPrev) * (d / days);
}
