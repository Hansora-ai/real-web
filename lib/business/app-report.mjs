// What people did in the Android app: how far each phone came, where it stopped, and the full path of each one.
// Input: public.app_activity_rows. A person is one visitor number, before and after signing in.
export function buildAppReport(data = {}, internal = []) {
  const people = new Map(), skip = new Set(internal);
  const rows = (data.rows || []).map(([at, user, visitor, session, type, id, label, page]) => ({ at, user, visitor, session, type, id: id || '', label: label || '', page: page || '/' }));
  const byUser = new Map(); // rows without a visitor number join the person's other rows
  for (const r of rows) if (r.user && r.visitor && !byUser.has(r.user)) byUser.set(r.user, r.visitor);
  for (const r of rows) {
    const key = r.visitor || byUser.get(r.user) || r.user || r.session;
    if (!people.has(key)) people.set(key, { key, users: new Set(), steps: [], errors: 0 });
    const p = people.get(key);
    if (r.user) p.users.add(r.user);
    p.steps.push(r);
  }
  const made = data.made || {}, paid = new Set(data.paid || []), fresh = new Set(data.signed_up || []);
  const count = (map, key) => { if (key) map[key] = (map[key] || 0) + 1; };
  const left = {}, why = {}, offers = {}, errors = {}, list = [];
  for (const p of people.values()) {
    if ([...p.users].some((u) => skip.has(u))) continue;
    const did = (...ids) => p.steps.some((s) => s.type === 'step' && ids.includes(s.id));
    const opened = p.steps.find((s) => s.id === 'app_open');
    const real = p.steps.filter((s) => !['app_left', 'app_back', 'app_open', 'page_error'].includes(s.id));
    const last = real[real.length - 1] || p.steps[p.steps.length - 1];
    const works = [...p.users].reduce((n, u) => n + Number(made[u] || 0), 0);
    const person = {
      first: p.steps[0].at, last: p.steps[p.steps.length - 1].at, users: [...p.users], version: '', where: '',
      signed_in: p.users.size > 0, signed_up: [...p.users].some((u) => fresh.has(u)), made: works,
      offer: did('offer_shown'), prices: p.steps.some((s) => /pricing/.test(s.page)), tapped_buy: did('buy_tapped'), paid: [...p.users].some((u) => paid.has(u)),
      last_page: last.page, last_step: last.type === 'step' ? last.id : last.label.slice(0, 40)
    };
    if (opened) { const [version = '', , zone = ''] = opened.label.split(' '); person.version = version; person.where = zone; }
    person.path = p.steps.slice(-120).map((s) => ({ at: s.at, page: s.page, what: s.type === 'step' ? s.id : `tap: ${s.label.slice(0, 40)}`, detail: s.type === 'step' && s.label !== s.id ? s.label : '' }));
    list.push(person);
    if (!person.paid) count(left, person.last_page);
    for (const s of p.steps) {
      if (s.type !== 'step') continue;
      if (s.id === 'why_not') count(why, s.label);
      if (/^offer_/.test(s.id)) count(offers, `${s.id.slice(6)}: ${s.label.split(' ')[0]}`);
      if (['page_error', 'buy_failed', 'buy_not_available', 'ad_failed', 'save_failed'].includes(s.id)) count(errors, `${s.id}: ${s.label}`);
    }
  }
  const n = (test) => list.filter(test).length;
  const sorted = (map) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 30);
  list.sort((a, b) => (a.last < b.last ? 1 : -1));
  return {
    funnel: [['Opened the app', list.length], ['Signed in', n((p) => p.signed_in)], ['New account', n((p) => p.signed_up)], ['Created something', n((p) => p.made > 0)],
      ['Saw the offer', n((p) => p.offer)], ['Opened prices', n((p) => p.prices)], ['Tapped Buy', n((p) => p.tapped_buy)], ['Paid', n((p) => p.paid)]],
    left: sorted(left), why: sorted(why), offers: sorted(offers), errors: sorted(errors), people: list.slice(0, 200)
  };
}
