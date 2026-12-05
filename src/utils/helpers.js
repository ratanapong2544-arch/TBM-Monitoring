import { formatDisplayDate } from './formatters';

export const loadHtml2Canvas = async () => {
  if (window.html2canvas) return window.html2canvas;
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
    script.onload = () => resolve(window.html2canvas);
    script.onerror = reject;
    document.head.appendChild(script);
  });
};

export const getLogicalShiftDate = (timeStr, activityShift, recordDate, recordShift) => {
  if (!timeStr || !recordDate) return formatDisplayDate(recordDate);
  const [h] = timeStr.split(':').map(Number);
  let ad = new Date(recordDate);

  if (recordShift === "Day" && activityShift === "Night" && h < 7) {
    ad.setDate(ad.getDate() - 1);
  }

  return formatDisplayDate(ad);
};

export const offsetRingNo = (currentRingStr, offset) => {
  if (!currentRingStr) return "";
  const match = String(currentRingStr).match(/^(\D+)(\d+)$/);
  if (match) {
    const prefix = match[1];
    const numStr = match[2];
    const nextNum = Math.max(0, parseInt(numStr, 10) + offset);
    return `${prefix}${String(nextNum).padStart(numStr.length, "0")}`;
  }
  return String(currentRingStr);
};

export const getRingByOffsetFromHistory = (baseRingNo, offset, history) => {
  if (!baseRingNo || !history || history.length === 0) return offsetRingNo(baseRingNo, offset);
  const index = history.findIndex((r) => String(r.ringNo).toUpperCase() === String(baseRingNo).toUpperCase());
  if (index !== -1) {
    const targetIndex = index + offset;
    if (targetIndex >= 0 && targetIndex < history.length) {
      return history[targetIndex].ringNo;
    }
  }
  return offsetRingNo(baseRingNo, offset);
};

// The sheet appends, so a ring recorded late sits below rings it comes before — and the forms, the
// header and the grout form read the LAST row as the latest ring (TBM2 2026-09-14: P1 recorded
// after P5, the form offered P2 next with P1's chainage). Permanent rings go by number. Everything
// else — temporary rings — keeps sheet order ahead of them: TBM1 counted T7 down to T1 before P1, so
// the sheet is the only order a temporary ring has. The sort is stable, so rows of one ring stay in
// the order the dedupe expects.
const PERMANENT_RING = /^P(\d+)$/;
export const inRingOrder = (rows) => {
  const permanentNumber = (row) => {
    const match = String(row && row.ringNo != null ? row.ringNo : "").trim().toUpperCase().match(PERMANENT_RING);
    return match ? parseInt(match[1], 10) : -1;
  };
  return [...rows].sort((a, b) => permanentNumber(a) - permanentNumber(b));
};

// A new permanent ring has to come next in line. TBM1 2026-12-02: P1275 was typed over the offered
// P1274 and took its chainage, so every later ring sat one ring off until P1274 was entered on
// 12-04 — over the offered P1284, with P1284's chainage. The regular form takes only the ring after
// the highest; a ring behind it goes through กรอกย้อนหลัง, and a ring already on the sheet is
// corrected at Data Log. Temporary rings count both ways (TBM1 T7→T1, TBM2 T7→T8), so only P rings.
export const permanentRingNumber = (ringNo) => {
  const match = String(ringNo == null ? "" : ringNo).trim().toUpperCase().match(PERMANENT_RING);
  return match ? parseInt(match[1], 10) : null;
};
export const ringOrderProblem = (records, ringNo, { late = false } = {}) => {
  const n = permanentRingNumber(ringNo);
  if (n == null) return null;
  const numbers = records.map(r => permanentRingNumber(r.ringNo)).filter(x => x != null);
  if (numbers.includes(n)) return `ริง P${n} บันทึกไว้แล้ว — จะแก้ข้อมูลริงนี้ ให้แก้ที่ Data Log · Segment`;
  if (numbers.length === 0) return null;
  const highest = Math.max(...numbers);
  if (late) {
    return n > highest ? `ริง P${n} อยู่หลังริงล่าสุด (P${highest}) — ไม่ใช่ริงย้อนหลัง ให้กดยกเลิกแล้วกรอกในฟอร์มปกติ` : null;
  }
  if (n === highest + 1) return null;
  return n > highest
    ? `ข้ามเลขริงไม่ได้ — ริงถัดไปคือ P${highest + 1} ต้องกรอก P${highest + 1} ก่อน`
    : `ริง P${n} อยู่ก่อนริงล่าสุด (P${highest}) — ริงที่ลืมกรอกให้กดปุ่ม "กรอกย้อนหลัง"`;
};

export const getRingNumeric = (ringStr) => {
  if (!ringStr) return 0;
  const match = String(ringStr).match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
};

export const calculateSoilVolume = (length) => {
  const l = parseFloat(length) || 0;
  const radius = 6.3 / 2;
  const volume = Math.PI * Math.pow(radius, 2) * l;
  return Number(volume || 0).toFixed(2);
};

export const handleFileUpload = (e, setFormData) => {
  const file = e.target.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onloadend = () => {
      setFormData((prev) => ({ ...prev, imageBase64: reader.result, imageName: `${Date.now()}_${file.name}` }));
    };
    reader.readAsDataURL(file);
  }
};

export const safeParseJSON = (jsonString, fallback) => {
  try {
    return typeof jsonString === 'string' ? JSON.parse(jsonString) : (jsonString || fallback);
  } catch (e) {
    return fallback;
  }
};

// Where a time bar SITS inside its shift, clamped to the 12-hour window, in minutes from the shift's
// start. Its length is the usual question and `shiftEventMinutes` below answers it — but not the
// only one: two bars covering the same minutes of one activity are one stoppage recorded twice, and
// telling that apart needs where they sit, not how long they are.
export const shiftEventWindow = (start, end, shift) => {
  const startH = shift === "Night" ? 19 : 7;
  const toMin = (t) => {
    if (!t) return null;
    const parts = String(t).split(":");
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    if (isNaN(h) || isNaN(m)) return null;
    let hh = h;
    if (shift === "Night") { if (hh < 19) hh += 24; } else { if (hh < 7) hh += 24; }
    return hh * 60 + m - startH * 60;
  };
  let s = toMin(start);
  let e = toMin(end);
  if (s === null || e === null) return [0, 0];
  s = Math.max(0, Math.min(s, 720));
  e = Math.max(0, Math.min(e, 720));
  if (e < s) e = s;
  return [s, e];
};

// นาทีของ event ใน shift หนึ่ง (อ้างอิงจุดเริ่มกะ: Day 07:00 / Night 19:00),
// รองรับคร่อมเที่ยงคืน + clamp 0..720 (12 ชม./กะ) — mirror ตรรกะใน ShiftReportView
export const shiftEventMinutes = (start, end, shift) => {
  const [s, e] = shiftEventWindow(start, end, shift);
  return e - s;
};

// One row per ring: a Completed row beats an In Progress one, otherwise the later row wins.
// Dedupe BEFORE filtering by date — a ring recorded twice on two dates is otherwise counted on both.
export const dedupeRings = (records) => {
  const map = new Map();
  records.forEach((r) => {
    const existing = map.get(r.ringNo);
    if (!existing || (existing.status === "In Progress" && r.status !== "In Progress") || existing.status === r.status) map.set(r.ringNo, r);
  });
  return Array.from(map.values());
};

// The shift a ring counts for in Day/Night splits: its install shift, else the record's Working Shift.
export const isDayRing = (r) => (r.installShift || r.shift) === "Day";

// Grout per ring: the latest record of each ring; a ratio never recorded is absent, not 0%.
export const groutPerRing = (records) => Array.from(new Map(records.map((r) => [r.ringNo, r])).values());
export const avgGroutRatio = (records) => {
  const ratios = groutPerRing(records).map((r) => Number(r.ratio || 0)).filter((v) => v > 0);
  return ratios.length > 0 ? ratios.reduce((s, v) => s + v, 0) / ratios.length : 0;
};
