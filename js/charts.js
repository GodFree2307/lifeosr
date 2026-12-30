// =========================================================================
// ГРАФИКИ (ЧИСТЫЕ SVG-КОМПОНЕНТЫ)
// =========================================================================
import { esc, fmtCompactAxis } from "./utils.js";

export function renderLineChart(points, color, unit, targetValue = null, isInteger = false, allowNegative = false) {
  if (!points.length) return "";
  const W = 520, H = 190, padL = 52, padR = 16, padT = 18, padB = 28;
  const cw = W - padL - padR, ch = H - padT - padB;
  const vals = points.map(p => p.value);
  if (targetValue !== null && !isNaN(targetValue)) vals.push(targetValue);
  const minV = Math.min(...vals), maxV = Math.max(...vals);
  const span = maxV - minV || 1;
  let lo, hi;
  if (isInteger) {
    const pad = Math.max(1, span * 0.15);
    lo = allowNegative ? Math.floor(minV - pad) : Math.max(0, Math.floor(minV - pad));
    hi = Math.ceil(maxV + pad);
    if (hi <= lo) hi = lo + 2;
  } else {
    lo = allowNegative ? minV - span * 0.15 : Math.max(0, minV - span * 0.15);
    hi = maxV + span * 0.15;
  }
  const useCompact = Math.max(Math.abs(lo), Math.abs(hi)) >= 10000;
  const fmtSignedCompact = (v) => (v < 0 ? "−" : "") + fmtCompactAxis(Math.abs(v));
  const fmtTick = (v) => useCompact ? fmtSignedCompact(v) : (isInteger ? String(Math.round(v)) : v.toFixed(1));
  const midVal = (lo + hi) / 2;
  const midLabel = useCompact
    ? fmtSignedCompact(midVal)
    : isInteger
      ? (Math.round(midVal) !== lo && Math.round(midVal) !== hi ? String(Math.round(midVal)) : "")
      : midVal.toFixed(1);

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? padL + cw / 2 : padL + (i / (points.length - 1)) * cw;
    const y = padT + ch - ((p.value - lo) / (hi - lo)) * ch;
    return { ...p, x, y };
  });

  let zeroLine = "";
  if (allowNegative && lo < 0 && hi > 0) {
    const zy = padT + ch - ((0 - lo) / (hi - lo)) * ch;
    zeroLine = `<line x1="${padL}" y1="${zy}" x2="${W - padR}" y2="${zy}" stroke="var(--text-muted)" stroke-width="1" stroke-dasharray="4,3" opacity="0.6" />`;
  }

  let targetLine = "";
  if (targetValue !== null && !isNaN(targetValue)) {
    const ty = padT + ch - ((targetValue - lo) / (hi - lo)) * ch;
    targetLine = `
      <line x1="${padL}" y1="${ty}" x2="${W - padR}" y2="${ty}" stroke="var(--green)" stroke-width="1.5" stroke-dasharray="5,4" />
      <text x="${W - padR - 4}" y="${Math.max(padT + 10, ty - 4)}" text-anchor="end" fill="var(--green)" font-size="10" font-weight="600">Цель: ${targetValue} ${unit}</text>
    `;
  }

  const labelStep = points.length > 7 ? Math.ceil((points.length - 1) / 6) : 1;
  const shouldShowX = (i) => {
    if (points.length <= 7) return true;
    if (i === 0 || i === points.length - 1) return true;
    return i % labelStep === 0 && (points.length - 1 - i) >= Math.ceil(labelStep / 2);
  };

  const poly = coords.map(c => `${c.x},${c.y}`).join(" ");
  return `
    <div class="chart-wrap">
      <svg class="svg-chart" viewBox="0 0 ${W} ${H}">
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--border)" stroke-dasharray="3,3" />
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">${fmtTick(hi)}</text>
        <line x1="${padL}" y1="${padT + ch / 2}" x2="${W - padR}" y2="${padT + ch / 2}" stroke="var(--border)" stroke-dasharray="3,3" opacity="0.7" />
        ${midLabel ? `<text x="${padL - 6}" y="${padT + ch / 2 + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">${midLabel}</text>` : ""}
        <line x1="${padL}" y1="${padT + ch}" x2="${W - padR}" y2="${padT + ch}" stroke="var(--border)" />
        <text x="${padL - 6}" y="${padT + ch + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">${fmtTick(lo)}</text>
        ${zeroLine}
        ${targetLine}
        ${coords.length > 1 ? `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${poly}" />` : ""}
        ${coords.map((c, i) => `
          <circle cx="${c.x}" cy="${c.y}" r="4.5" fill="${color}"><title>${esc(c.tip)}</title></circle>
          ${shouldShowX(i) ? `<text x="${c.x}" y="${H - 8}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${c.label}</text>` : ""}
        `).join("")}
      </svg>
    </div>
  `;
}
