// Draws a 1200x630 summary image on a canvas (used for "Download image" and the social preview).
import { aud, audWords, dateLabel } from './format.js';

export function drawSnapshot(canvas, { gross, net, perPerson, when, sourceLine }) {
  const W = 1200;
  const H = 630;
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  const mono = "'JetBrains Mono', ui-monospace, monospace";
  const sans = 'system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
  c.fillStyle = '#020617';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = '#334155';
  c.lineWidth = 2;
  c.strokeRect(24, 24, W - 48, H - 48);
  c.textAlign = 'center';

  c.fillStyle = '#f1f5f9';
  c.font = `700 54px ${mono}`;
  c.fillText('AUSTRALIAN DEBT CLOCK', W / 2, 118);
  c.fillStyle = '#fbbf24';
  c.font = `700 22px ${mono}`;
  c.fillText('LIVE ESTIMATE BASED ON OFFICIAL FIGURES', W / 2, 158);

  c.fillStyle = '#cbd5e1';
  c.font = `500 26px ${sans}`;
  c.fillText('Australian Government gross debt (federal)', W / 2, 238);
  c.fillStyle = '#fbbf24';
  fitText(c, gross != null ? aud(gross) : 'Data unavailable', W / 2, 330, W - 140, 96, mono);

  c.fillStyle = '#f1f5f9';
  c.font = `700 34px ${mono}`;
  const line2 = [net != null ? `Net debt ${audWords(net)}` : null, perPerson != null ? `${aud(perPerson)} gross debt per person` : null].filter(Boolean).join('   ·   ');
  c.fillText(line2, W / 2, 410);

  c.fillStyle = '#94a3b8';
  c.font = `400 22px ${sans}`;
  c.fillText(`Estimate for ${when}`, W / 2, 490);
  fitText(c, sourceLine, W / 2, 530, W - 140, 20, sans, '400', '#94a3b8');
  return canvas;
}

function fitText(c, text, x, y, maxW, size, family, weight = '700', color) {
  let s = size;
  do {
    c.font = `${weight} ${s}px ${family}`;
    s -= 2;
  } while (c.measureText(text).width > maxW && s > 10);
  if (color) c.fillStyle = color;
  c.fillText(text, x, y);
}

export function snapshotFacts(federal, nowValues, now = new Date()) {
  const F = federal.figures;
  const when = now.toLocaleString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' (Sydney time)';
  return {
    ...nowValues,
    when,
    sourceLine: `Straight line from ${audWords(F.grossDebtActual.value)} (${dateLabel(F.grossDebtActual.asAt)}) to ${audWords(F.grossDebtForecast.value)} forecast (${dateLabel(F.grossDebtForecast.asAt)}). Source: ${F.grossDebtForecast.source.split(',')[0]}`,
  };
}
