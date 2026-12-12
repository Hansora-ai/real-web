/* Search Models action: upscale one of the user's finished videos (below 1080p) to 1080p with KIE Video Upscale.
   The server takes the file from the user's own saved result (source_run_id), checks its real length and price,
   and charges only after the user confirms that price. Replaces the old "Make it 1080p" Seedance re-render. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VideoUpscaleUI = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const busy = new Set();
  const SHARP = /^(1080p?|1440p?|2k|4k|2160p?)$/i;
  function resolutionOf(data) {
    const m = data.meta || {};
    const diag = m.client_diagnostic && typeof m.client_diagnostic === 'object' ? m.client_diagnostic : {};
    return String(m.resolution || diag.resolution || m.quality || data.resolution || '').trim();
  }
  function eligible(data) {
    if (!data) return false;
    const m = data.meta || {};
    const runId = m.run_id || data.run_id;
    const status = String(data.status || m.status || '').toLowerCase();
    return String(data.kind || '').toLowerCase() === 'video' && !!data.result_url && !!runId
      && /(ready|done|complete|success)/.test(status || 'ready')
      && m.tool_feature !== 'video-upscale' && !/upscale/i.test(String(data.provider || ''))
      && m.source_feature !== 'video-upscale' && !SHARP.test(resolutionOf(data)) && !data.__upscaleRefused;
  }
  function text() {
    const lang = document.documentElement.lang || '';
    if (lang.startsWith('ru')) return { chip: '1080p', wide: 'Улучшить до 1080p', title: 'Улучшить до 1080p', copy: 'Ваше видео останется в истории. Рядом появится более чёткая копия в 1080p.', credits: 'кредитов', create: 'Улучшить', cancel: 'Отмена', checking: 'Проверяем цену…', started: 'Улучшение до 1080p запущено. Результат появится в истории.' };
    if (lang.startsWith('hy') || lang.startsWith('arm')) return { chip: '1080p', wide: 'Բարելավել մինչև 1080p', title: 'Բարելավել մինչև 1080p', copy: 'Ձեր տեսանյութը կմնա պատմության մեջ։ Կողքին կավելանա ավելի հստակ 1080p տարբերակ։', credits: 'կրեդիտ', create: 'Բարելավել', cancel: 'Չեղարկել', checking: 'Ստուգում ենք գինը…', started: 'Բարելավումը մինչև 1080p սկսվել է։ Արդյունքը կհայտնվի պատմության մեջ։' };
    return { chip: '1080p', wide: 'Upscale to 1080p', title: 'Upscale to 1080p', copy: 'Your video stays in history. A sharper 1080p copy is added next to it.', credits: 'credits', create: 'Upscale', cancel: 'Cancel', checking: 'Checking the price…', started: 'Upscaling to 1080p. The sharper copy will appear in your history.' };
  }
  function addStyle() {
    if (document.getElementById('video-upscale-style')) return;
    const style = document.createElement('style'); style.id = 'video-upscale-style';
    style.textContent = '.video-upscale-chip{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;min-width:44px;height:32px;padding:0 8px;gap:3px;border-radius:999px;border:1px solid #ffffff33;background:linear-gradient(135deg,#06b6d4,#6366f1);color:#fff;font-size:10px;font-weight:700;cursor:pointer}'
      + '.video-upscale-chip[hidden],.video-upscale-wide[hidden]{display:none!important}.video-upscale-chip:disabled,.video-upscale-wide:disabled{opacity:.6;cursor:wait}'
      + '.video-upscale-wide{grid-column:1/-1;display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;padding:12px 16px;border:0;border-radius:14px;background:linear-gradient(135deg,#06b6d4,#6366f1 55%,#a855f7);color:#fff;font-size:15px;font-weight:800;cursor:pointer;box-shadow:0 10px 30px #6366f155}'
      + '.video-upscale-wide small{font-weight:700;opacity:.85}.video-upscale-wide svg{width:18px;height:18px}'
      + '.video-upscale-dialog{box-sizing:border-box;width:min(380px,calc(100vw - 32px));padding:24px;border:1px solid #7775;border-radius:20px;background:#17191f;color:#f7f7fa;box-shadow:0 20px 80px #0009}'
      + '.video-upscale-dialog::backdrop{background:#0009}.video-upscale-dialog h2{font-size:21px;margin:0 0 12px}.video-upscale-dialog p{font-size:14px;line-height:1.5;margin:10px 0;color:#bfc0cc}'
      + '.video-upscale-dialog .upscale-price{font-size:23px;font-weight:700;color:#a5f3fc}.video-upscale-dialog footer{display:flex;gap:10px;justify-content:flex-end;margin-top:22px}'
      + '.video-upscale-dialog button{border:1px solid #7775;border-radius:10px;padding:10px 14px;background:#282b34;color:#fff;cursor:pointer}.video-upscale-dialog button.upscale-submit{background:linear-gradient(135deg,#06b6d4,#6366f1);border:0;font-weight:700}'
      + '.video-upscale-dialog button:disabled{opacity:.6;cursor:wait}';
    document.head.appendChild(style);
  }
  const ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 18V5m-5 5 5-5 5 5M4 17v4h16v-4"/></svg>';
  function uuid() {
    try { return crypto.randomUUID(); } catch { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  }
  // hooks: uid(), token(), start(runId, original) → placeholder context, accepted(reply, context, message),
  // rejected(error, context). variant: 'chip' (result cards) or 'wide' (preview window).
  function createButton(initial, hooks, variant = 'chip') {
    let data = { ...initial };
    const t = text();
    addStyle();
    const button = document.createElement('button'); button.type = 'button';
    button.className = variant === 'wide' ? 'video-upscale-wide' : 'video-upscale-chip';
    button.title = t.wide; button.setAttribute('aria-label', t.wide);
    button.innerHTML = variant === 'wide' ? ICON + '<span>' + t.wide + '</span>' : ICON + '<span>' + t.chip + '</span>';
    const update = next => {
      data = { ...data, ...(next || {}), meta: { ...(data.meta || {}), ...((next && next.meta) || {}) } };
      button.hidden = !eligible(data);
      button.style.setProperty('display', button.hidden ? 'none' : (variant === 'wide' ? 'flex' : 'inline-flex'), 'important');
    };
    async function send(body) {
      const token = await hooks.token();
      const res = await fetch('/.netlify/functions/run-upscale', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body)
      });
      const reply = await res.json().catch(() => ({}));
      return { res, reply };
    }
    button.addEventListener('click', async event => {
      event.preventDefault(); event.stopPropagation();
      const sourceRun = (data.meta && data.meta.run_id) || data.run_id;
      if (!eligible(data) || busy.has(sourceRun)) return;
      busy.add(sourceRun); button.disabled = true; button.setAttribute('aria-busy', 'true');
      let dialog;
      const release = () => { busy.delete(sourceRun); button.disabled = false; button.removeAttribute('aria-busy'); };
      try {
        const uid = await hooks.uid();
        const runId = uid + '-upscale-' + uuid();
        const base = { uid, run_id: runId, kind: 'video', source_run_id: sourceRun, videoResolution: '1080P', fileName: 'upscale.mp4' };
        // First call: no price yet, so the server only measures the video and answers with its verified price.
        const quote = await send({ ...base, expected_credits: -1 });
        const credits = Number(quote.reply.displayed_credits);
        if (quote.res.status !== 409 || !Number.isInteger(credits) || credits <= 0) {
          if (quote.reply.code === 'already_1080p') { data.__upscaleRefused = true; update({}); }
          throw Error(quote.reply.error || 'The upscale price is unavailable. Try again.');
        }
        dialog = document.createElement('dialog'); dialog.className = 'video-upscale-dialog';
        const title = document.createElement('h2'); title.textContent = t.title;
        const copy = document.createElement('p'); copy.textContent = t.copy;
        const price = document.createElement('p'); price.className = 'upscale-price'; price.textContent = credits + ' ' + t.credits;
        const message = document.createElement('p'); message.setAttribute('role', 'status');
        const footer = document.createElement('footer');
        const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = t.cancel;
        const submit = document.createElement('button'); submit.type = 'button'; submit.className = 'upscale-submit'; submit.textContent = t.create;
        footer.append(cancel, submit); dialog.append(title, copy, price, message, footer); document.body.append(dialog);
        let submitting = false;
        dialog.addEventListener('cancel', e => { if (submitting) e.preventDefault(); });
        dialog.addEventListener('close', () => { dialog.remove(); release(); }, { once: true });
        cancel.addEventListener('click', () => dialog.close());
        submit.addEventListener('click', async () => {
          if (submitting) return;
          submitting = true; submit.disabled = true; cancel.disabled = true;
          let context, sent = false;
          try {
            context = hooks.start(runId, data);
            sent = true;
            const { res, reply } = await send({ ...base, expected_credits: credits });
            if (!res.ok || reply.submitted === false) throw Object.assign(Error(reply.error || 'Could not start the upscale.'), { status: res.status });
            await hooks.accepted({ ...reply, run_id: reply.run_id || runId }, context, t.started);
            dialog.close();
          } catch (error) {
            if (sent && !error.status) {
              // The server may have accepted a request whose answer was lost: follow the same run, never resend.
              await hooks.accepted({ run_id: runId, status: 'pending', submission_uncertain: true }, context, t.started);
              dialog.close();
            } else {
              await hooks.rejected(error, context);
              message.textContent = error.message;
              submitting = false; submit.disabled = false; cancel.disabled = false;
            }
          }
        });
        dialog.showModal();
      } catch (error) {
        if (dialog) dialog.remove();
        release();
        await hooks.rejected(error, null);
      }
    });
    update(data);
    return { button, update };
  }
  return { eligible, createButton, resolutionOf };
});
