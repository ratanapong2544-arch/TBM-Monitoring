import { distancePlanKey, loadDistancePlan, saveDistancePlan, plannedDistanceToNow } from "./planConfig";

beforeEach(() => { localStorage.clear(); });

test("distancePlanKey: TBM1 = legacy key; อื่น = suffix", () => {
  expect(distancePlanKey("TBM1")).toBe("tbmDistancePlanConfig");
  expect(distancePlanKey("TBM2")).toBe("tbmDistancePlanConfig__TBM2");
});

test("load/saveDistancePlan: per-machine roundtrip, แยก key", () => {
  saveDistancePlan("TBM1", { ranges: [{ startMonth: "2024-11", mode: "distance", distancePerMonth: 300 }] });
  saveDistancePlan("TBM2", { ranges: [{ startMonth: "2026-08", mode: "distance", distancePerMonth: 100 }] });
  expect(loadDistancePlan("TBM1").ranges[0].distancePerMonth).toBe(300);
  expect(loadDistancePlan("TBM2").ranges[0].distancePerMonth).toBe(100);
  expect(localStorage.getItem("tbmDistancePlanConfig")).toContain("300");
  expect(localStorage.getItem("tbmDistancePlanConfig__TBM2")).toContain("100");
});

test("loadDistancePlan: ไม่มี/เสีย → {ranges:[]}", () => {
  expect(loadDistancePlan("TBM2")).toEqual({ ranges: [] });
  localStorage.setItem("tbmDistancePlanConfig__TBM2", "{bad json");
  expect(loadDistancePlan("TBM2")).toEqual({ ranges: [] });
});

test("plannedDistanceToNow: ranges ว่าง / ไม่มี asOfMonth → 0", () => {
  expect(plannedDistanceToNow({ ranges: [] }, { asOfMonth: "2026-06" })).toBe(0);
  expect(plannedDistanceToNow({ ranges: [{ startMonth: "2024-11", mode: "distance", distancePerMonth: 100 }] }, {})).toBe(0);
});

test("plannedDistanceToNow: mode distance สะสมรายเดือน (3 เดือน × 100 = 300)", () => {
  const cfg = { ranges: [{ startMonth: "2024-11", endMonth: "2025-12", mode: "distance", distancePerMonth: 100 }] };
  expect(plannedDistanceToNow(cfg, { asOfMonth: "2025-01" })).toBe(300);
});

test("plannedDistanceToNow: mode rings = ringsPerDay*avgLength*30", () => {
  const cfg = { ranges: [{ startMonth: "2024-11", endMonth: "2025-12", mode: "rings", ringsPerDay: 1, avgLength: 1.2 }] };
  expect(plannedDistanceToNow(cfg, { asOfMonth: "2024-11" })).toBe(36);
});

test("plannedDistanceToNow: range อนาคต (asOf ก่อน startMonth) → 0", () => {
  const cfg = { ranges: [{ startMonth: "2026-08", mode: "distance", distancePerMonth: 100 }] };
  expect(plannedDistanceToNow(cfg, { asOfMonth: "2026-06" })).toBe(0);
});

test("plannedDistanceToNow: clamp ด้วย totalRouteDistance เฉพาะเมื่อ >0", () => {
  const cfg = { ranges: [{ startMonth: "2024-11", endMonth: "2030-12", mode: "distance", distancePerMonth: 1000 }] };
  expect(plannedDistanceToNow(cfg, { asOfMonth: "2025-05" })).toBe(7000);
  expect(plannedDistanceToNow(cfg, { asOfMonth: "2025-05", totalRouteDistance: 500 })).toBe(500);
});

test("withAnchoredPlanAcc: plan starts from actual the day before it begins, null before", () => {
  const { withAnchoredPlanAcc } = require("./planConfig");
  const cfg = { basePlanAcc: 999, ranges: [{ start: "2026-10-26", end: "2026-10-27", dailyPlan: 8 }, { start: "2026-10-28", end: "2026-10-28", dailyPlan: 0 }] };
  const rows = [
    { date: "2026-10-24", dayRings: 5, nightRings: 4, actualAcc: 100 },
    { date: "2026-10-25", dayRings: 2, nightRings: 2, actualAcc: 104 },
    { date: "2026-10-27", dayRings: 3, nightRings: 3, actualAcc: 110 },
    { date: "2026-10-28", dayRings: 1, nightRings: 0, actualAcc: 111 },
  ];
  expect(withAnchoredPlanAcc(rows, cfg).map((r) => r.planAcc)).toEqual([null, null, 120, 120]);
  // window opens after the plan began (e.g. a month view): anchored on the window's first day
  const month = [{ date: "2026-10-27", dayRings: 3, nightRings: 3, actualAcc: 6 }];
  expect(withAnchoredPlanAcc(month, cfg)[0].planAcc).toBe(8);
  // a month whose first rings come late still counts the plan from the month's first day
  expect(withAnchoredPlanAcc(month, cfg, "2026-10-01")[0].planAcc).toBe(16);
  expect(withAnchoredPlanAcc(rows, { ranges: [] })[0].planAcc).toBe(null);
});

test("plannedDistanceToDate spreads the current month over its days", () => {
  const { plannedDistanceToDate } = require("./planConfig");
  const cfg = { ranges: [{ startMonth: "2026-11", endMonth: "2026-11", mode: "distance", distancePerMonth: 300 }, { startMonth: "2026-12", endMonth: "2026-12", mode: "distance", distancePerMonth: 310 }] };
  expect(plannedDistanceToDate(cfg, { asOfDate: "2026-12-05" })).toBeCloseTo(350);
  expect(plannedDistanceToDate(cfg, { asOfDate: "2026-11-30" })).toBeCloseTo(300);
});
