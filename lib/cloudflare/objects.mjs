// Cloudflare's helpers for work a normal function cannot do. `DurableObject` comes from cloudflare:workers.
const MINUTE = 60_000;
export const IDLE_MS = 3 * MINUTE; // The container costs money only while it is awake.
const LONGEST_MS = 20 * MINUTE; // Longer than the longest job; alarm() stops it much sooner.
const START_MS = 25_000;
const PORT = 8080;
const SIZE = 'standard-2'; // 1 processor and 6 GB: enough for three jobs at once.
export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// "-background" functions: answered with 202 at once, then run for up to 15 minutes. Like Netlify, a run that crashes is
// tried again after one minute and after two more.
export function backgroundJobs(DurableObject, runFunction) {
  return class BackgroundJob extends DurableObject {
    async fetch(request) {
      // A timer has one job per name: a slow run is not started a second time beside itself, and a run that crashes is
      // not repeated, because the next one comes by itself.
      const timer = request.headers.has('x-timer');
      const running = timer && await this.ctx.storage.get('job');
      if (running && Date.now() - running.started < LONGEST_MS) return new Response(null, { status: 409 });
      await this.ctx.storage.put('job', { started: Date.now(), tries: timer ? 1 : 3, url: request.url, method: request.method, headers: [...request.headers], body: request.body ? await request.arrayBuffer() : null, attempt: 0 });
      await this.ctx.storage.setAlarm(Date.now());
      return new Response(null, { status: 202 });
    }

    async alarm() {
      const job = await this.ctx.storage.get('job');
      if (!job) return;
      const { url, method, headers, body, tries = 3 } = job;
      // Counted before it starts: a run cut off by Cloudflare must not repeat forever.
      const attempt = job.attempt + 1;
      await this.ctx.storage.put('job', { ...job, attempt });
      try {
        if (attempt <= tries) await runFunction(new Request(url, { method, headers, body }), this.env);
      } catch (error) {
        console.error('background function failed', new URL(url).pathname, attempt, error?.message);
        if (attempt < tries) return void await this.ctx.storage.setAlarm(Date.now() + attempt * MINUTE);
      }
      await this.ctx.storage.deleteAll();
    }
  };
}

// One container. It starts when it is needed and stops after three quiet minutes.
export function heavyContainer(DurableObject) {
  return class HeavyContainer extends DurableObject {
    constructor(ctx, env) {
      super(ctx, env);
      if (ctx.container?.running) void ctx.blockConcurrencyWhile(() => ctx.container.setInactivityTimeout(LONGEST_MS));
    }

    port() { return this.ctx.container.getTcpPort(PORT); }

    async answers() {
      return this.port().fetch('http://container/idle', { signal: AbortSignal.timeout(2000) }).then((response) => response.ok, () => false);
    }

    async ready() {
      const { container } = this.ctx;
      if (container.running && await this.answers()) return;
      const env = Object.fromEntries(Object.entries(this.env).filter(([, value]) => typeof value === 'string'));
      let problem = 'no answer';
      // Usually up in a few seconds. One that does not come up is replaced once.
      for (const start of [1, 2]) {
        if (!container.running) {
          container.start({ image: container.images.base, instance: SIZE, env, enableInternet: true });
          // Otherwise Cloudflare stops it soon after the last request, in the middle of a long job.
          await container.setInactivityTimeout(LONGEST_MS);
          container.monitor().catch((error) => { problem = error?.message || problem; });
        }
        for (const until = Date.now() + START_MS; container.running && Date.now() < until; await pause(200)) if (await this.answers()) return;
        console.error('video container did not start', start, problem);
        await container.destroy().catch(() => {});
      }
      throw new Error(`The video container did not start: ${problem}`);
    }

    async fetch(request) {
      this.starting ||= this.ready().finally(() => { this.starting = null; });
      await this.starting;
      if (!await this.ctx.storage.getAlarm()) await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
      const url = new URL(request.url);
      const forward = new Request(request, { headers: new Headers([...request.headers, ['x-container-url', request.url]]) });
      return this.port().fetch(`http://container${url.pathname}${url.search}`, forward);
    }

    async alarm() {
      if (!this.ctx.container.running) return;
      // The container knows best whether something is still running, also after this object was restarted.
      const state = await this.port().fetch('http://container/idle', { signal: AbortSignal.timeout(5000) }).then((response) => response.json()).catch(() => null);
      // After an update of the site a free container is replaced by the new version.
      const old = (await this.ctx.container.inspect())?.image !== this.ctx.container.images.base;
      if (state && !state.active && (old || state.idleMs >= IDLE_MS)) return void await this.ctx.container.destroy();
      if (state) this.silent = 0; else if ((this.silent = (this.silent || 0) + 1) >= 3) return void await this.ctx.container.destroy();
      await this.ctx.storage.setAlarm(Date.now() + Math.max(15_000, IDLE_MS - (state?.active ? 0 : state?.idleMs || 0)));
    }
  };
}

// Sends work to the first container with room; a full one answers 503 with "x-busy".
export function askContainer(namespace, count) {
  return async (path, init) => {
    const request = path instanceof Request ? path : new Request(`https://container${path}`, init);
    const body = request.body ? await request.arrayBuffer() : undefined;
    let response;
    for (let round = 0; round < 20; round += 1) {
      for (let index = 0; index < count; index += 1) {
        response = await namespace.getByName(`heavy-${index}`).fetch(new Request(request.url, { method: request.method, headers: request.headers, body, signal: request.signal }));
        if (!response.headers.has('x-busy')) return response;
      }
      await pause(1500);
    }
    throw new Error('The server is busy. Please try again.');
  };
}
