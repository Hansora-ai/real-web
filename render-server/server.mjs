// Hansora render server (Google Cloud Run). Runs Motion Studio for runs that have no user browser (ChatGPT):
// a headless Chrome opens Hansora's own render page (/motion-studio/render-job.html) and runs the website's code.
// It holds ONE secret: RENDER_SECRET, shared with Hansora so only Hansora can send jobs. No database, payment or
// provider keys live here, so the AI-written animation code (which runs in Chrome's locked sandbox anyway) can't
// reach anything. Each job gets a fresh browser context; Cloud Run runs one job per instance (--concurrency=1).
import http from "node:http";
import { chromium } from "playwright";
import { allowedOrigin } from "./origin.mjs";
import { renderEdit, analyzeClips, measureClips, intakeClips } from "./edit.mjs";

// Video Editor jobs run ffmpeg directly (no browser).
const EDITOR_JOBS = { edit: renderEdit, analyze: analyzeClips, measure: measureClips, intake: intakeClips };

const SECRET = process.env.RENDER_SECRET || "";
const PORT = Number(process.env.PORT) || 8080;
const JOB_TIMEOUT_MS = 50 * 60 * 1000;

let browser = null;
async function getBrowser() {
  if (browser?.isConnected()) return browser;
  browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"] });
  return browser;
}

// kind: "prepare" | "render". hooks.beforeGoto(page) is for tests (serves the site from disk).
export async function runJob(kind, { origin, args }, hooks = {}) {
  if (!allowedOrigin(origin)) throw Object.assign(Error("origin_not_allowed"), { status: 400 });
  const context = await (await getBrowser()).newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    if (hooks.beforeGoto) await hooks.beforeGoto(page);
    await page.goto(`${origin}/motion-studio/render-job.html`, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => window.motionReady === true, null, { timeout: 60000 });
    const call = kind === "prepare" ? (a) => window.motionPrepare(a) : (a) => window.motionRender(a);
    return await Promise.race([
      page.evaluate(call, args),
      new Promise((_, reject) => setTimeout(() => reject(Error("render_timeout")), JOB_TIMEOUT_MS)),
    ]);
  } catch (error) {
    throw Object.assign(Error(String(error?.message || error).split("\n")[0].slice(0, 300)), { status: error?.status || 500, pageErrors: errors.slice(0, 5) });
  } finally {
    await context.close().catch(() => {});
  }
}

function send(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

export function createServer(hooks = {}) {
  return http.createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true });
    const kind = req.method === "POST" && { "/prepare": "prepare", "/render": "render", "/edit": "edit", "/analyze": "analyze", "/measure": "measure", "/intake": "intake" }[req.url];
    if (!kind) return send(res, 404, { error: "not_found" });
    if (!SECRET || req.headers.authorization !== `Bearer ${SECRET}`) return send(res, 401, { error: "unauthorized" });
    let body = "";
    for await (const chunk of req) { body += chunk; if (body.length > 20 * 1024 * 1024) return send(res, 413, { error: "too_large" }); }
    let job;
    try { job = JSON.parse(body); } catch { return send(res, 400, { error: "bad_json" }); }
    const started = Date.now();
    try {
      const result = EDITOR_JOBS[kind] ? await EDITOR_JOBS[kind](job?.args || {}) : await runJob(kind, job, hooks);
      console.log(JSON.stringify({ kind, ok: true, ms: Date.now() - started }));
      send(res, 200, { ok: true, result });
    } catch (error) {
      console.error(JSON.stringify({ kind, ok: false, ms: Date.now() - started, error: error.message, page: error.pageErrors }));
      send(res, error.status === 400 ? 400 : 500, { ok: false, error: error.message });
    }
  });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  createServer().listen(PORT, () => console.log(`render server on ${PORT}`));
}
