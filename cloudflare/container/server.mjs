// The container for ffmpeg and sharp work, reachable only through the Worker. Every job gets its own process: the video
// tool blocks the process it runs in, and its memory is freed when the job ends (like one Netlify function run).
import { fork } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const JOB = fileURLToPath(new URL('./job.mjs', import.meta.url));
const MAX_JOBS = Number(process.env.CONTAINER_JOBS || 3);
const LIMIT_MS = 15 * 60_000;
let active = 0, last = Date.now(), closing = false;

function run(message) {
  return new Promise((resolve, reject) => {
    const child = fork(JOB, { serialization: 'advanced' });
    const timer = setTimeout(() => child.kill('SIGKILL'), LIMIT_MS);
    let answer;
    child.on('message', (value) => { answer = value; if (!message.background) resolve(value); });
    child.on('error', reject);
    child.on('close', (code) => { clearTimeout(timer); active -= 1; last = Date.now(); if (answer) resolve(answer); else reject(new Error(`The job stopped (${code}).`)); });
    active += 1;
    child.send(message);
  });
}

// Same as Netlify: a background run that crashes is tried again after one minute and after two more.
async function background(message) {
  for (const wait of [1, 2, 0]) {
    try { const { failed } = await run(message); if (!failed) return; console.error('background function failed', message.name, failed); } catch (error) { console.error('background function failed', message.name, error.message); }
    if (!wait) return;
    active += 1; // Stay awake for the next try.
    await new Promise((resolve) => setTimeout(resolve, wait * 60_000));
    active -= 1;
  }
}

export const server = createServer(async (req, res) => {
  const send = (status, headers, body) => { res.writeHead(status, headers); res.end(body); };
  try {
    if (req.url === '/idle') return send(200, { 'content-type': 'application/json' }, JSON.stringify({ active, idleMs: Date.now() - last }));
    const parts = []; for await (const part of req) parts.push(part);
    const body = Buffer.concat(parts);
    if (closing || active >= MAX_JOBS) return send(503, { 'x-busy': '1' }, '');
    last = Date.now();
    if (req.url === '/task') { const { text } = await run({ task: body.toString() }); return send(200, { 'content-type': 'application/json' }, text); }
    const url = req.headers['x-container-url'] || '';
    const name = new URL(url).pathname.match(/^\/\.netlify\/functions\/([\w-]+)/)?.[1];
    if (!name) return send(404, {}, '');
    const headers = Object.entries(req.headers).filter(([key]) => !['x-container-url', 'host', 'connection', 'transfer-encoding', 'content-length'].includes(key));
    const message = { name, url, method: req.method, headers, body };
    if (/-background$/.test(name)) { background({ ...message, background: true }); return send(202, {}, ''); }
    const answer = await run(message);
    if (answer.failed) throw new Error(answer.failed);
    send(answer.status, answer.headers, answer.body);
  } catch (error) {
    console.error('container request failed', req.url, error.message);
    if (!res.headersSent) send(502, { 'content-type': 'application/json' }, JSON.stringify({ error: { message: 'The file could not be processed. Please try again.' } }));
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(8080, '0.0.0.0');
  // Cloudflare asks before it stops a container for maintenance: finish what is running, take nothing new.
  process.on('SIGTERM', () => { closing = true; setInterval(() => { if (!active) process.exit(0); }, 250); });
}
