// Motion Studio animation templates. Every element of a plan is drawn on a canvas at time t,
// so the live preview and the exported MP4 use exactly the same pictures.

const FONT = '"Noto Sans", "Noto Sans Armenian", Inter, system-ui, sans-serif';
const PALETTE = {
  violet: ["#c4b5fd", "#7c3aed"], blue: ["#7dd3fc", "#2563eb"], pink: ["#f9a8d4", "#db2777"],
  green: ["#86efac", "#16a34a"], orange: ["#fdba74", "#ea580c"], gold: ["#fde68a", "#f59e0b"],
  white: ["#ffffff", "#94a3b8"],
};

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeInOut = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const back = (x) => { x = clamp(x); const c = 1.70158, c3 = c + 1; return 1 + c3 * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const lerp = (a, b, x) => a + (b - a) * x;
const colors = (e) => PALETTE[e.accent] || PALETTE.violet;

// How far an element is into its entrance (0→1) and how visible it still is before it leaves (1→0).
function life(e, t, inDur = 0.5, outDur = 0.35) {
  const enter = clamp((t - e.start) / inDur), leave = clamp((e.end - t) / outDur);
  return { enter, leave, vis: Math.min(easeOut(enter), easeOut(leave)), local: t - e.start, span: e.end - e.start };
}

// Anchor point for a position, inside a safe margin.
function anchor(position, W, H) {
  const mx = W * 0.08, my = H * 0.1;
  const x = /left/.test(position) ? mx : /right/.test(position) ? W - mx : W / 2;
  const y = /top/.test(position) ? my : /bottom/.test(position) ? H - my : H / 2;
  const align = /left/.test(position) ? "left" : /right/.test(position) ? "right" : "center";
  const valign = /top/.test(position) ? "top" : /bottom/.test(position) ? "bottom" : "middle";
  return { x, y, align, valign };
}

function font(ctx, size, weight = 800, style = "") { ctx.font = `${style} ${weight} ${Math.round(size)}px ${FONT}`; }

function wrap(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) { const kept = lines.slice(0, maxLines); kept[maxLines - 1] += "…"; return kept; }
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// Frosted dark panel with a soft accent rim.
function glass(ctx, x, y, w, h, r, e, alpha = 1) {
  const [c1, c2] = colors(e);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = h * 0.35; ctx.shadowOffsetY = h * 0.08;
  roundRect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, "rgba(22,22,34,.86)"); g.addColorStop(1, "rgba(10,10,18,.9)");
  ctx.fillStyle = g; ctx.fill();
  ctx.shadowColor = "transparent";
  const rim = ctx.createLinearGradient(x, y, x + w, y + h);
  rim.addColorStop(0, c1); rim.addColorStop(1, c2);
  ctx.lineWidth = Math.max(1.5, h * 0.018); ctx.strokeStyle = rim; ctx.globalAlpha *= 0.85; ctx.stroke();
  ctx.restore();
}

function gradientFill(ctx, x0, y0, x1, y1, e) {
  const [c1, c2] = colors(e), g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  return g;
}

// Deterministic "random" numbers so the same frame always looks the same.
const seeded = (seed) => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };

function blockTop(a, h) { return a.valign === "top" ? a.y : a.valign === "bottom" ? a.y - h : a.y - h / 2; }
function blockLeft(a, w) { return a.align === "left" ? a.x : a.align === "right" ? a.x - w : a.x - w / 2; }

const DRAW = {
  title(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.8);
    if (L.vis <= 0) return;
    const size = u * 0.085;
    font(ctx, size, 900);
    const lines = wrap(ctx, e.text, W * 0.8, 3);
    const lh = size * 1.12, total = lines.length * lh + size * 0.5;
    const a = anchor(e.position === "left" || e.position === "right" ? e.position : e.position, W, H);
    let y = blockTop(a, total) + size * 0.85;
    let index = 0;
    ctx.save();
    ctx.textBaseline = "alphabetic";
    for (const line of lines) {
      const words = line.split(" ");
      const widths = words.map((w) => ctx.measureText(w + " ").width);
      const lineW = widths.reduce((s, v) => s + v, 0) - ctx.measureText(" ").width;
      let x = blockLeft(a, lineW);
      words.forEach((w, i) => {
        const k = easeOut(clamp((L.local - index * 0.07) / 0.45));
        ctx.globalAlpha = Math.min(k, easeOut(L.leave));
        const last = index === lines.join(" ").split(" ").length - 1;
        ctx.fillStyle = last ? gradientFill(ctx, x, y - size, x + widths[i], y, e) : "#ffffff";
        ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = size * 0.35; ctx.shadowOffsetY = size * 0.06;
        ctx.fillText(w, x, y + (1 - k) * size * 0.45);
        x += widths[i]; index++;
      });
      y += lh;
    }
    // accent underline that grows in
    ctx.shadowColor = "transparent";
    const bar = easeInOut(clamp((L.local - 0.25) / 0.6)) * Math.min(W * 0.8, size * 4);
    ctx.globalAlpha = L.vis;
    ctx.fillStyle = gradientFill(ctx, 0, 0, bar || 1, 0, e);
    roundRect(ctx, blockLeft(a, bar), y - lh + size * 0.32, bar, size * 0.12, size * 0.06); ctx.fill();
    ctx.restore();
  },

  keyword(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.45);
    if (L.vis <= 0) return;
    const size = u * 0.058, s = back(L.enter) * easeOut(L.leave);
    font(ctx, size, 900);
    const tw = ctx.measureText(e.text).width, padX = size * 0.7, w = tw + padX * 2, h = size * 1.7;
    const a = anchor(e.position, W, H), cx = blockLeft(a, w) + w / 2, cy = blockTop(a, h) + h / 2;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(-0.045 * (1 - L.enter * 0.4)); ctx.scale(s, s);
    ctx.shadowColor = colors(e)[1]; ctx.shadowBlur = size * 0.9;
    roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fillStyle = gradientFill(ctx, -w / 2, 0, w / 2, 0, e); ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = e.accent === "white" || e.accent === "gold" ? "#0b0b12" : "#ffffff";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(e.text, 0, size * 0.04);
    // sparkles
    const rnd = seeded(Math.round(e.start * 100) + 7);
    for (let i = 0; i < 6; i++) {
      const ang = rnd() * Math.PI * 2, dist = (w * 0.55 + rnd() * size) * easeOut(L.enter);
      ctx.globalAlpha = (1 - clamp(L.local / 0.9)) * 0.9;
      ctx.fillStyle = colors(e)[0];
      ctx.beginPath(); ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist * 0.6, size * 0.09, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  },

  lower_third(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.6);
    if (L.vis <= 0) return;
    const size = u * 0.045, sub = u * 0.03;
    font(ctx, size, 850); const tw = ctx.measureText(e.text).width;
    font(ctx, sub, 500); const sw = e.subtext ? ctx.measureText(e.subtext).width : 0;
    const w = Math.max(tw, sw) + size * 1.6, h = e.subtext ? size * 2.7 : size * 1.8;
    const pos = /top/.test(e.position) ? "top-left" : /right/.test(e.position) ? "bottom-right" : "bottom-left";
    const a = anchor(pos, W, H), x = blockLeft(a, w), y = blockTop(a, h);
    const slide = (1 - easeOut(L.enter)) * (a.align === "right" ? 1 : -1) * w * 0.6;
    ctx.save();
    ctx.translate(slide, 0); ctx.globalAlpha = L.vis;
    glass(ctx, x, y, w, h, size * 0.45, e);
    ctx.fillStyle = gradientFill(ctx, x, y, x, y + h, e);
    roundRect(ctx, x + size * 0.35, y + h * 0.18, size * 0.16, h * 0.64, size * 0.08); ctx.fill();
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    font(ctx, size, 850); ctx.fillStyle = "#fff";
    ctx.fillText(e.text, x + size * 0.85, y + (e.subtext ? size * 1.25 : size * 1.22));
    if (e.subtext) { font(ctx, sub, 500); ctx.fillStyle = "rgba(255,255,255,.72)"; ctx.fillText(e.subtext, x + size * 0.85, y + size * 2.15); }
    ctx.restore();
  },

  stat(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.5);
    if (L.vis <= 0) return;
    const size = u * 0.11, r = size * 1.05;
    const a = anchor(e.position, W, H), total = r * 2 + (e.text ? size * 0.6 : 0);
    const cx = blockLeft(a, r * 2) + r, cy = blockTop(a, total) + r;
    const k = easeOut(clamp(L.local / Math.min(1.6, L.span * 0.7)));
    const decimals = Math.abs(e.value) < 10 && !Number.isInteger(e.value) ? 1 : 0;
    const shown = (e.value * k).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    ctx.save();
    ctx.globalAlpha = L.vis;
    ctx.translate(cx, cy); ctx.scale(lerp(0.85, 1, back(L.enter)), lerp(0.85, 1, back(L.enter))); ctx.translate(-cx, -cy);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(10,10,18,.78)"; ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = r * 0.5; ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = r * 0.09; ctx.strokeStyle = "rgba(255,255,255,.1)"; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    ctx.strokeStyle = gradientFill(ctx, cx - r, cy - r, cx + r, cy + r, e); ctx.lineCap = "round"; ctx.stroke();
    let fs = size * 0.62; font(ctx, fs, 900);
    const label = `${e.prefix}${shown}${e.suffix}`;
    while (ctx.measureText(label).width > r * 1.6 && fs > 8) { fs *= 0.92; font(ctx, fs, 900); }
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(label, cx, cy + fs * 0.04);
    if (e.text) {
      font(ctx, size * 0.24, 700); ctx.fillStyle = "#fff";
      ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = size * 0.2;
      ctx.fillText(e.text, cx, cy + r + size * 0.38);
    }
    ctx.restore();
  },

  list(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.5);
    if (L.vis <= 0) return;
    const size = u * 0.036, rowH = size * 1.9, title = e.text ? size * 2.1 : size * 0.6;
    font(ctx, size, 650);
    const width = Math.min(W * 0.62, Math.max(...e.items.map((i) => ctx.measureText(i).width), e.text ? ctx.measureText(e.text).width * 1.2 : 0) + size * 4);
    const h = title + rowH * e.items.length + size * 0.7;
    const a = anchor(e.position, W, H), x = blockLeft(a, width), y = blockTop(a, h);
    ctx.save();
    ctx.globalAlpha = L.vis;
    ctx.translate(0, (1 - easeOut(L.enter)) * size * 1.5);
    glass(ctx, x, y, width, h, size * 0.8, e);
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    if (e.text) { font(ctx, size * 1.05, 850); ctx.fillStyle = "#fff"; ctx.fillText(e.text, x + size * 1, y + size * 1.25); }
    const per = Math.max(0.25, Math.min(0.7, (L.span - 0.6) / Math.max(1, e.items.length)));
    e.items.forEach((item, i) => {
      const k = easeOut(clamp((L.local - 0.3 - i * per) / 0.35));
      const ry = y + title + rowH * i + rowH / 2;
      ctx.globalAlpha = L.vis * k;
      const cx = x + size * 1.35;
      ctx.beginPath(); ctx.arc(cx, ry, size * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = gradientFill(ctx, cx - size, ry, cx + size, ry, e); ctx.fill();
      ctx.strokeStyle = "#0b0b12"; ctx.lineWidth = size * 0.14; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(cx - size * 0.24, ry); ctx.lineTo(cx - size * 0.05, ry + size * 0.2); ctx.lineTo(cx + size * 0.28, ry - size * 0.18); ctx.stroke();
      font(ctx, size, 650); ctx.fillStyle = "#fff";
      ctx.fillText(item, cx + size * 1.05 + (1 - k) * size, ry);
    });
    ctx.restore();
  },

  emoji(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.5);
    if (L.vis <= 0) return;
    const size = u * 0.14, a = anchor(e.position, W, H);
    const cx = blockLeft(a, size) + size / 2, cy = blockTop(a, size) + size / 2 - Math.sin(L.local * 2.2) * size * 0.06;
    ctx.save();
    const rnd = seeded(Math.round(e.start * 100) + 3);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + rnd() * 0.4, d = size * (0.45 + easeOut(clamp(L.local / 0.7)) * 0.75);
      ctx.globalAlpha = (1 - clamp(L.local / 0.8)) * L.vis;
      ctx.fillStyle = i % 2 ? colors(e)[0] : colors(e)[1];
      ctx.beginPath(); ctx.arc(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d, size * 0.045 * (1 + rnd()), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = L.vis;
    const s = back(L.enter) * (0.85 + 0.15 * easeOut(L.leave));
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.rotate(Math.sin(L.local * 3) * 0.06);
    ctx.font = `${Math.round(size)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = size * 0.25;
    ctx.fillText(e.emoji, 0, 0);
    ctx.restore();
  },

  callout(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.55);
    if (L.vis <= 0) return;
    const size = u * 0.042, sub = u * 0.03, width = Math.min(W * 0.46, u * 0.9);
    font(ctx, size, 850); const tl = wrap(ctx, e.text, width - size * 2, 2);
    font(ctx, sub, 500); const sl = e.subtext ? wrap(ctx, e.subtext, width - size * 2, 3) : [];
    const h = size * 1.1 + tl.length * size * 1.2 + sl.length * sub * 1.35 + size * 0.9;
    const pos = e.position === "center" ? "right" : e.position;
    const a = anchor(pos, W, H), x = blockLeft(a, width), y = blockTop(a, h);
    const dir = a.align === "left" ? -1 : 1;
    ctx.save();
    ctx.globalAlpha = L.vis;
    ctx.translate((1 - easeOut(L.enter)) * dir * width * 0.35, 0);
    glass(ctx, x, y, width, h, size * 0.6, e);
    ctx.fillStyle = gradientFill(ctx, x, y, x + width, y, e);
    roundRect(ctx, x, y, width, size * 0.22, size * 0.11); ctx.fill();
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    let ty = y + size * 1.55;
    font(ctx, size, 850); ctx.fillStyle = "#fff";
    for (const l of tl) { ctx.fillText(l, x + size, ty); ty += size * 1.2; }
    font(ctx, sub, 500); ctx.fillStyle = "rgba(255,255,255,.78)";
    for (const l of sl) { ctx.fillText(l, x + size, ty); ty += sub * 1.35; }
    ctx.restore();
  },

  steps(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.5);
    if (L.vis <= 0) return;
    const n = e.items.length, size = u * 0.032, width = Math.min(W * 0.84, n * u * 0.3), dot = size * 1.4;
    const h = dot * 2 + size * 2.4 + (e.text ? size * 2 : 0);
    const a = anchor(e.position === "center" ? "bottom" : e.position, W, H), x = blockLeft(a, width), y = blockTop(a, h);
    const progress = easeInOut(clamp((L.local - 0.3) / Math.max(0.6, L.span - 0.8))) * (n - 1);
    ctx.save();
    ctx.globalAlpha = L.vis;
    ctx.translate(0, (1 - easeOut(L.enter)) * size * 1.5);
    glass(ctx, x, y, width, h, size * 0.9, e);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let top = y + size * 0.6;
    if (e.text) { font(ctx, size * 1.05, 850); ctx.fillStyle = "#fff"; ctx.fillText(e.text, x + width / 2, top + size * 0.9); top += size * 2; }
    const pad = width / (n * 2), cy = top + dot;
    ctx.lineWidth = size * 0.3; ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,.14)";
    ctx.beginPath(); ctx.moveTo(x + pad, cy); ctx.lineTo(x + width - pad, cy); ctx.stroke();
    ctx.strokeStyle = gradientFill(ctx, x, cy, x + width, cy, e);
    ctx.beginPath(); ctx.moveTo(x + pad, cy); ctx.lineTo(x + pad + (width - pad * 2) * (n > 1 ? progress / (n - 1) : 1), cy); ctx.stroke();
    e.items.forEach((item, i) => {
      const cx = x + pad + (n > 1 ? (width - pad * 2) * (i / (n - 1)) : (width - pad * 2) / 2);
      const on = progress >= i - 0.05;
      ctx.beginPath(); ctx.arc(cx, cy, dot * (on ? 0.62 : 0.5), 0, Math.PI * 2);
      ctx.fillStyle = on ? gradientFill(ctx, cx - dot, cy, cx + dot, cy, e) : "rgba(255,255,255,.16)"; ctx.fill();
      font(ctx, size * 0.85, 850); ctx.fillStyle = on ? "#0b0b12" : "rgba(255,255,255,.7)";
      ctx.fillText(String(i + 1), cx, cy + 1);
      font(ctx, size * 0.82, on ? 750 : 500); ctx.fillStyle = on ? "#fff" : "rgba(255,255,255,.55)";
      const label = wrap(ctx, item, (width / n) * 0.92, 1)[0];
      ctx.fillText(label, cx, cy + dot + size * 1.1);
    });
    ctx.restore();
  },

  quote(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.7);
    if (L.vis <= 0) return;
    const size = u * 0.05;
    font(ctx, size, 700, "italic");
    const lines = wrap(ctx, e.text, W * 0.72, 3), lh = size * 1.3;
    const h = lines.length * lh + size * 1.8 + (e.subtext ? size * 1.2 : 0);
    const a = anchor(e.position, W, H), top = blockTop(a, h);
    ctx.save();
    ctx.globalAlpha = L.vis;
    const s = lerp(0.94, 1, easeOut(L.enter)), cx = W / 2, cy = top + h / 2;
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy);
    ctx.textAlign = a.align === "center" ? "center" : a.align; ctx.textBaseline = "alphabetic";
    const xText = a.align === "left" ? a.x : a.align === "right" ? a.x : W / 2;
    font(ctx, size * 2.6, 900); ctx.fillStyle = gradientFill(ctx, xText - size, top, xText + size, top + size * 2, e);
    ctx.fillText("“", xText, top + size * 2.1);
    font(ctx, size, 700, "italic"); ctx.fillStyle = "#fff";
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = size * 0.4;
    let y = top + size * 2.4;
    lines.forEach((l, i) => {
      ctx.globalAlpha = L.vis * easeOut(clamp((L.local - 0.2 - i * 0.15) / 0.5));
      ctx.fillText(l, xText, y); y += lh;
    });
    if (e.subtext) { font(ctx, size * 0.55, 600); ctx.globalAlpha = L.vis * 0.8; ctx.fillText(`— ${e.subtext}`, xText, y + size * 0.3); }
    ctx.restore();
  },

  cta(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.5);
    if (L.vis <= 0) return;
    const size = u * 0.05;
    font(ctx, size, 850);
    const tw = ctx.measureText(e.text).width, w = tw + size * 3.2, h = size * 2.1;
    const a = anchor(e.position === "center" ? "bottom" : e.position, W, H);
    const x = blockLeft(a, w), y = blockTop(a, h), pulse = 1 + Math.sin(L.local * 5) * 0.025;
    ctx.save();
    ctx.globalAlpha = L.vis;
    ctx.translate(x + w / 2, y + h / 2); ctx.scale(back(L.enter) * pulse, back(L.enter) * pulse); ctx.translate(-(x + w / 2), -(y + h / 2));
    ctx.shadowColor = colors(e)[1]; ctx.shadowBlur = size * 1.2;
    roundRect(ctx, x, y, w, h, h / 2); ctx.fillStyle = gradientFill(ctx, x, y, x + w, y + h, e); ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.save(); roundRect(ctx, x, y, w, h, h / 2); ctx.clip();
    const sweep = ((L.local * 0.6) % 1.4) - 0.2;
    const g = ctx.createLinearGradient(x + w * sweep - w * 0.2, y, x + w * sweep + w * 0.2, y + h);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,.45)"); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.restore();
    const dark = e.accent === "white" || e.accent === "gold";
    ctx.fillStyle = dark ? "#0b0b12" : "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(e.text, x + size * 1.1, y + h / 2 + size * 0.03);
    const ax = x + w - size * 1.35, ay = y + h / 2, nudge = Math.sin(L.local * 5) * size * 0.08;
    ctx.strokeStyle = dark ? "#0b0b12" : "#fff"; ctx.lineWidth = size * 0.14; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(ax - size * 0.4 + nudge, ay); ctx.lineTo(ax + size * 0.3 + nudge, ay);
    ctx.moveTo(ax + nudge, ay - size * 0.3); ctx.lineTo(ax + size * 0.3 + nudge, ay); ctx.lineTo(ax + nudge, ay + size * 0.3); ctx.stroke();
    ctx.restore();
  },

  highlight_bar(ctx, e, t, W, H, u) {
    const L = life(e, t, 0.55);
    if (L.vis <= 0) return;
    const size = u * 0.045, h = size * 2.1;
    const y = /top/.test(e.position) ? H * 0.1 : /center/.test(e.position) ? H / 2 - h / 2 : H * 0.9 - h;
    const reveal = easeInOut(L.enter) * W;
    ctx.save();
    ctx.globalAlpha = easeOut(L.leave);
    ctx.beginPath(); ctx.rect(0, y - size, reveal, h + size * 2); ctx.clip();
    ctx.fillStyle = "rgba(8,8,14,.82)"; ctx.fillRect(0, y, W, h);
    ctx.fillStyle = gradientFill(ctx, 0, y, W, y, e); ctx.fillRect(0, y, W, size * 0.16); ctx.fillRect(0, y + h - size * 0.16, W, size * 0.16);
    font(ctx, size, 850); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const text = e.subtext ? `${e.text}  •  ${e.subtext}` : e.text;
    ctx.fillText(wrap(ctx, text, W * 0.92, 1)[0], W / 2, y + h / 2 + size * 0.03);
    ctx.restore();
  },

  flash(ctx, e, t, W, H) {
    const span = Math.max(0.3, e.end - e.start), k = clamp((t - e.start) / span);
    if (k <= 0 || k >= 1) return;
    ctx.save();
    ctx.globalAlpha = Math.sin(k * Math.PI) * 0.55;
    const g = ctx.createLinearGradient(W * (k * 2 - 1), 0, W * (k * 2), H);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, colors(e)[0]); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  },
};

// Draws every element visible at time t (zoom is applied to the video, not drawn here).
export function drawPlan(ctx, plan, t, W, H, sizeScale = 1) {
  if (!plan?.elements) return;
  const u = Math.min(W, H) * sizeScale;
  for (const e of plan.elements) {
    if (e.type === "zoom" || t < e.start || t > e.end) continue;
    const draw = DRAW[e.type];
    if (!draw) continue;
    ctx.save();
    try { draw(ctx, e, t, W, H, u); } catch {}
    ctx.restore();
  }
}

// Camera punch-in on the speaker at time t: scale and focus point (0..1).
export function zoomAt(plan, t) {
  let scale = 1, fx = 0.5, fy = 0.42;
  for (const e of plan?.elements || []) {
    if (e.type !== "zoom" || t < e.start || t > e.end) continue;
    const target = clamp(e.value > 1 ? e.value : 1.15, 1.03, 1.35);
    const k = Math.min(easeInOut((t - e.start) / 0.6), easeInOut((e.end - t) / 0.6));
    scale = Math.max(scale, lerp(1, target, k));
    fx = /left/.test(e.position) ? 0.3 : /right/.test(e.position) ? 0.7 : 0.5;
    fy = /top/.test(e.position) ? 0.3 : /bottom/.test(e.position) ? 0.65 : 0.42;
  }
  return { scale, fx, fy };
}

// Draws the video picture with the current zoom into a box.
// Draws the speaker's video into its frame (zoom.frame: x, y, w, h as fractions of the box, r = corner
// roundness 0..1; default the whole box). The picture is cropped to the frame's shape around fx/fy and zoomed.
export function drawVideo(ctx, image, iw, ih, box, zoom) {
  const { scale = 1, fx = 0.5, fy = 0.45, frame } = zoom;
  const f = frame || { x: 0, y: 0, w: 1, h: 1, r: 0 };
  const dx = box.x + f.x * box.w, dy = box.y + f.y * box.h, dw = f.w * box.w, dh = f.h * box.h;
  if (!(dw >= 1 && dh >= 1)) return;
  const aspect = dw / dh;
  let sw = iw, sh = iw / aspect;
  if (sh > ih) { sh = ih; sw = ih * aspect; }
  sw /= Math.max(1, scale); sh /= Math.max(1, scale);
  const sx = clamp(iw * fx - sw / 2, 0, iw - sw), sy = clamp(ih * fy - sh / 2, 0, ih - sh);
  const r = (Math.min(dw, dh) / 2) * clamp(Number(f.r) || 0);
  if (r < 0.5) { ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh); return; }
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(dx, dy, dw, dh, r); else ctx.rect(dx, dy, dw, dh);
  ctx.clip();
  ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
  ctx.restore();
}
