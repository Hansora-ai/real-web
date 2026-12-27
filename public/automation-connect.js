(async function () {
  'use strict';
  const api = window.HansoraAutomation;
  const loading = document.querySelector('#connect-loading');
  const errorBox = document.querySelector('#connect-error');
  const workflow = document.querySelector('#connect-workflow');
  // On phones Meta's WhatsApp window opens in this same tab and comes back here with ?code=&state= (a popup tab
  // could not send the result back). The business and channel are restored from what was saved before leaving.
  const WA_REDIRECT_KEY = 'hansora.whatsapp.redirect';
  const WA_REDIRECT_URI = `${location.origin}/automation-connect.html`;
  const waReturn = (() => {
    const query = new URLSearchParams(location.search);
    if (!query.has('state') || !(query.has('code') || query.has('error'))) return null;
    // localStorage, not sessionStorage: if Meta ends in another tab, that tab finishes the connection.
    let saved = null; try { saved = JSON.parse(localStorage.getItem(WA_REDIRECT_KEY) || 'null'); localStorage.removeItem(WA_REDIRECT_KEY); } catch (_) {}
    if (!saved || saved.state !== query.get('state') || !saved.business || !(Date.now() - Number(saved.at) < 3600000)) return null;
    const result = { business:saved.business, code:query.get('code') || '' };
    history.replaceState(null, '', `${location.pathname}?business=${encodeURIComponent(saved.business)}&channel=whatsapp`);
    return result;
  })();
  const channel = new URLSearchParams(location.search).get('channel');
  const params = new URLSearchParams(location.search);
  const businessId = params.get('business') || (api.isLocalPreview ? 'preview' : '');
  const user = await api.requireUser(location.pathname + location.search);
  if (!user) return;
  const ui = window.HansoraUI;

  const configurations = {
    instagram: {
      kicker:'INSTAGRAM CONNECTION', title:'Connect Instagram',
      subtitle:'Connect one professional account for DMs and comment automations.',
      requirementsTitle:'Prepare your Instagram business account',
      requirementsDescription:'The account must be an Instagram professional account you are authorized to manage.',
      requirements:['A Business or Creator Instagram account','You can manage that account'],
      authorizeTitle:'Connect your Instagram account', authorizeDescription:'Sign in with Meta and choose the Instagram account your AI employee should answer for.',
      providerMark:'instagram', providerLabel:'Continue with Instagram', providerHelp:'Opens the official Meta window', logo:'instagram',
      permissions:['Read and reply to Instagram messages','Read comments and publish replies','Read basic account and post information'],
      accounts:[{name:'Luma Studio',detail:'@luma.studio · Instagram Business',mark:'AS'},{name:'Luma Kitchens',detail:'@luma.kitchens · Instagram Business',mark:'AK'}],
      primaryLabel:'Answer Instagram DMs', primaryHelp:'Use the shared AI employee for new private messages'
    },
    whatsapp: {
      kicker:'WHATSAPP CONNECTION', title:'Connect WhatsApp',
      subtitle:'Connect a WhatsApp Business number to the same AI employee.',
      requirementsTitle:'Prepare your WhatsApp Business account',
      requirementsDescription:'Use a business number you are authorized to manage.',
      requirements:['Your number in the WhatsApp Business app','A Facebook account'],
      authorizeTitle:'Connect your WhatsApp Business number', authorizeDescription:'Sign in with Meta and pick the number your AI employee should answer on.',
      providerMark:'whatsapp', providerLabel:'Continue with WhatsApp', providerHelp:'Opens the official Meta window', logo:'whatsapp',
      permissions:['Receive new WhatsApp messages','Send replies from the selected number','Read the business profile and number status'],
      accounts:[{name:'Luma Studio',detail:'+1 555 010 0000 · WhatsApp Business',mark:'WA'},{name:'Luma Support',detail:'+1 555 010 0001 · WhatsApp Business',mark:'WS'}],
      primaryLabel:'Answer WhatsApp messages', primaryHelp:'Use the shared AI employee for new customer chats'
    },
    telegram: {
      kicker:'TELEGRAM CONNECTION', title:'Connect Telegram',
      subtitle:'Your AI employee answers customers who write to your own Telegram account – as you, with your name and photo.',
      requirementsTitle:'Prepare Telegram Business', requirementsDescription:'Telegram Business (part of Telegram Premium) lets a chatbot answer chats for you.',
      requirements:['Telegram Premium on your account (Telegram Business)','The Telegram app on your phone or computer'],
      authorizeTitle:'Connect your Telegram account', authorizeDescription:'Open Hansora\'s bot, press Start, then add it in Telegram Business → Chatbots. No password or token needed.',
      providerMark:'telegram', providerLabel:'Continue with Telegram', providerHelp:'Opens Telegram', logo:'telegram',
      permissions:['Read the chats you allow in Telegram Business','Reply in those chats as you','You choose which chats it can answer'],
      accounts:[{name:'Luma Studio',detail:'@luma_studio · Telegram',mark:'TG'}],
      primaryLabel:'Answer Telegram messages', primaryHelp:'Use the shared AI employee for chats you allowed'
    },
    messenger: {
      kicker:'MESSENGER CONNECTION', title:'Connect Messenger',
      subtitle:'Answer Facebook Messenger chats of your Facebook Page with the same AI employee.',
      requirementsTitle:'Prepare your Facebook Page', requirementsDescription:'You need to manage the Page on Facebook.',
      requirements:['A Facebook Page for your business','You are an admin of that Page'],
      authorizeTitle:'Connect your Facebook Page', authorizeDescription:'Sign in with Facebook and choose the Page your AI employee should answer for.',
      providerMark:'messenger', providerLabel:'Continue with Facebook', providerHelp:'Opens the official Meta window', logo:'messenger',
      permissions:['Receive messages sent to your Page','Reply from your Page','Read the Page name and picture'],
      accounts:[{name:'Luma Studio',detail:'Facebook Page',mark:'FB'}],
      primaryLabel:'Answer Messenger chats', primaryHelp:'Use the shared AI employee for new Messenger chats'
    },
    tiktok: {
      kicker:'TIKTOK CONNECTION', title:'Connect TikTok',
      subtitle:'Connect one TikTok account for comment automations.',
      requirementsTitle:'Prepare your TikTok Business account', requirementsDescription:'Comment automations work with TikTok Business accounts.',
      requirements:['A TikTok Business account (TikTok app → Settings → Account → Switch to Business account)'],
      authorizeTitle:'Connect your TikTok account', authorizeDescription:'Sign in with TikTok and allow Hansora to reply to comments for you.',
      providerMark:'tiktok', providerLabel:'Continue with TikTok', providerHelp:'Opens the official TikTok window', logo:'tiktok',
      permissions:['Read and reply to comments on your videos','See your videos, so you can choose them','Read your account name and photo'],
      accounts:[{name:'Luma Studio',detail:'@luma.studio · TikTok Business',mark:'TT'}],
      primaryLabel:'Answer TikTok messages', primaryHelp:'Use the shared AI employee for new TikTok direct messages'
    }
  };
  const config = configurations[channel];
  if (!config) return fail('Choose a channel from the AI employee workspace.');
  const CHANNEL_TYPE = { instagram: 'instagram_dm', whatsapp: 'whatsapp', telegram: 'telegram', messenger: 'messenger', tiktok: 'tiktok' }[channel];
  const ACCOUNT_MARK = { instagram: 'IG', whatsapp: 'WA', telegram: 'TG', messenger: 'FB', tiktok: 'TT' }[channel];

  // TikTok has not approved direct messages for Hansora yet, so there is nothing to set up about messages:
  // its page is one step (the account), and it is finished as soon as TikTok is connected.
  const accountOnly = channel === 'tiktok';
  let currentStep = 0;
  let highestUnlocked = 0;
  let providerConnected = false;
  let selectedAccount = '';
  let connectedAccount = null;
  let isLive = false;
  let editing = false;
  const steps = [...document.querySelectorAll('[data-connect-step]')];
  const progress = [...document.querySelectorAll('[data-connect-progress]')];
  const previousButton = document.querySelector('#connect-previous');
  const nextButton = document.querySelector('#connect-next');
  const finishButton = document.querySelector('#connect-finish');
  if (!api.isLocalPreview && !/^[0-9a-f-]{36}$/i.test(businessId)) return fail('This business connection link is invalid.');
  const previewQuery = api.isLocalPreview && location.protocol !== 'file:' ? '&preview=1' : '';
  document.querySelector('#connect-back').href = `automation-agent.html?id=${encodeURIComponent(businessId)}${previewQuery}`;
  document.title = `${config.title} — Hansora Automation`;
  fillCopy();
  renderAccounts();
  await loadDraft();
  if (params.get('authorized') === '1' && channel === 'instagram') {
    providerConnected = true;
    if (params.get('account')) { connectedAccount = {name:params.get('account'), detail:`${params.get('account')} · Instagram`, mark:'IG'}; renderAccounts(); }
    markAuthorized();
    highestUnlocked = 3;
    document.querySelector('#connect-save-state').textContent = 'Meta account authorized · review settings to activate';
  }
  // Back from TikTok's window: connected (continue with the settings) or an error to show.
  if (channel === 'tiktok' && params.get('tiktok') === 'connected') {
    providerConnected = true; markAuthorized(); highestUnlocked = Math.max(highestUnlocked, 3);
    document.querySelector('#connect-save-state').textContent = 'TikTok connected · review settings to activate';
  } else if (channel === 'tiktok' && params.get('tiktok') === 'error') {
    showError(params.get('reason') === 'expired' ? 'The TikTok window took too long. Press Continue with TikTok again.' : `TikTok could not be connected${params.get('reason') ? `: ${params.get('reason')}` : ''}. Please try again.`);
  }
  // The "just connected" marker is shown once; a later reload reads the real state from the database.
  if (channel === 'tiktok' && params.has('tiktok')) {
    try { const clean = new URL(location.href); ['tiktok', 'reason'].forEach(key => clean.searchParams.delete(key)); history.replaceState(null, '', clean.pathname + clean.search + clean.hash); } catch (_) {}
  }
  loading.hidden = true;
  workflow.hidden = false;
  if (accountOnly) { showStep(0); finishAccountOnly(); }
  else if (isLive) { highestUnlocked = 3; renderReview(); showStep(3); } else showStep(0);

  nextButton.addEventListener('click', () => {
    // Before anything is connected, this button starts the connection (same as the provider card).
    if (currentStep === 0 && !providerConnected) return document.querySelector('#provider-connect').click();
    if (!validateStep(currentStep)) return;
    highestUnlocked = Math.max(highestUnlocked, currentStep + 1);
    if (currentStep === 2) renderReview();
    showStep(Math.min(3, currentStep + 1));
  });
  previousButton.addEventListener('click', () => showStep(Math.max(0, currentStep - 1)));
  finishButton.addEventListener('click', () => {
    // A live channel opens on its summary: "Edit" walks through the settings, the last page saves them.
    if (isLive && !editing) { editing = true; return showStep(1); }
    saveDraft();
  });
  progress.forEach((button, index) => button.addEventListener('click', () => { if (index <= highestUnlocked) showStep(index); }));
  document.querySelector('#provider-connect').addEventListener('click', async () => {
    if (!api.isLocalPreview) {
      if (channel === 'whatsapp') return beginWhatsAppSignup();
      if (channel === 'telegram') return beginTelegramConnect();
      if (channel === 'messenger') return beginMessengerConnect();
      if (channel === 'tiktok') return beginTikTokConnect();
      const button = document.querySelector('#provider-connect'); button.disabled = true;
      document.querySelector('#connect-save-state').textContent = 'Preparing secure Meta authorization…';
      try {
        const response = await api.authenticatedFetch('/.netlify/functions/automation-meta-start',{method:'POST',body:JSON.stringify({business_id:businessId})});
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.authorization_url) throw new Error(result.error || 'meta_connection_unavailable');
        location.assign(result.authorization_url);
      } catch (error) { button.disabled = false; showError(api.displayError(error)); }
      return;
    }
    providerConnected = true;
    markAuthorized();
    document.querySelector('#connect-save-state').textContent = 'Connected (preview)';
    errorBox.hidden = true;
  });
  document.querySelector('#account-options').addEventListener('change', event => {
    if (event.target.name !== 'connected_account') return;
    selectedAccount = event.target.value;
    document.querySelector('#connect-save-state').textContent = 'Account selected';
  });
  document.querySelectorAll('.connection-settings input, #reply-delay').forEach(input => input.addEventListener('change', () => {
    document.querySelector('#connect-save-state').textContent = 'Settings changed';
  }));

  function fillCopy() {
    document.querySelector('#connect-logo').className = `ui-connect-logo ${config.logo}`;
    document.querySelector('#connect-logo').innerHTML = ui.icon(config.logo);
    document.querySelector('#connect-title').textContent = config.title;
    document.querySelector('#connect-subtitle').textContent = config.subtitle;
    document.querySelector('#requirements-list').innerHTML = `<span>You need</span>${config.requirements.map(item => `<div>${ui.icon('check')}${escapeHtml(item)}</div>`).join('')}`;
    document.querySelector('#authorize-title').textContent = config.authorizeTitle;
    document.querySelector('#authorize-description').textContent = config.authorizeDescription;
    document.querySelector('#provider-mark').innerHTML = ui.icon(config.providerMark);
    document.querySelector('#provider-mark').className = `ui-provider-mark ${config.logo}`;
    document.querySelector('#provider-button-label').textContent = config.providerLabel;
    document.querySelector('#provider-button-help').textContent = config.providerHelp;
    document.querySelector('#permission-list').innerHTML = `<li class="ui-permissions-title">Hansora will be able to</li>${config.permissions.map(item => `<li>${escapeHtml(item)}</li>`).join('')}`;
    document.querySelector('#primary-reply-label').textContent = config.primaryLabel;
    document.querySelector('#primary-reply-help').textContent = config.primaryHelp;
  }

  function renderAccounts() {
    // The sample accounts (e.g. "Luma Studio") are only for the demo; a real owner never sees them.
    const channelName = config.title.replace('Connect ', '');
    const accounts=connectedAccount?[connectedAccount]:api.isLocalPreview?config.accounts:[{name:`Your ${channelName} account`,detail:`${channelName} account`,mark:ACCOUNT_MARK}];
    document.querySelector('#account-options').innerHTML = accounts.map((account,index) => `<label class="ui-option"><input type="radio" name="connected_account" value="${escapeHtml(account.detail)}"${index === 0 ? ' checked' : ''}><span class="ui-option-mark">${escapeHtml(account.mark)}</span><span class="ui-option-text"><strong>${escapeHtml(account.name)}</strong><small>${escapeHtml(account.detail)}</small></span><span class="ui-option-radio" aria-hidden="true"></span></label>`).join('');
    selectedAccount = accounts[0]?.detail||'';
  }

  function showStep(index) {
    currentStep = index;
    steps.forEach((step,stepIndex) => step.hidden = stepIndex !== index);
    progress.forEach((button,stepIndex) => {
      button.classList.toggle('active', stepIndex === index);
      button.classList.toggle('done', stepIndex < index);
      button.classList.toggle('reachable', stepIndex !== index && stepIndex <= highestUnlocked);
    });
    document.querySelector('.ui-stepper').style.setProperty('--progress-num', String(index / 3));
    previousButton.hidden = index === 0;
    nextButton.hidden = index === 3;
    finishButton.hidden = index !== 3;
    if (isLive && index < 3) editing = true;
    updateFooter();
  }

  function updateFooter() {
    renderTikTokComments();
    nextButton.textContent = currentStep === 0 && !providerConnected ? 'Connect' : 'Continue';
    finishButton.disabled = false;
    finishButton.textContent = !isLive ? 'Go live' : editing ? 'Save changes' : 'Edit';
    document.querySelector('#review-title').textContent = isLive && !editing ? 'Live now' : isLive ? 'Save your changes' : 'Ready to go live';
    document.querySelector('#review-help').textContent = isLive && !editing ? (channel === 'instagram' && !checked('#automatic-replies') ? 'Instagram is connected for comments. The AI does not answer messages. Choose Edit to change the settings.' : 'Your AI employee is answering here. Choose Edit to change the settings.') : isLive ? 'Your AI employee keeps answering with the new settings.' : 'Customers get AI replies as soon as you turn this on.';
    renderDmSwitch();
  }

  // TikTok, once connected: the way to its comment automations (they are not set up on this page).
  function renderTikTokComments() {
    const row = document.querySelector('#tiktok-comments-row');
    row.hidden = !(channel === 'tiktok' && providerConnected);
    document.querySelector('#tiktok-comments-link').href = `automation-workflows.html?business=${encodeURIComponent(businessId)}&platform=tiktok${previewQuery}`;
  }

  // One-step channels: no progress bar or footer. A new connection is saved as connected right away. The AI stays off
  // for direct messages, so nothing starts answering them by itself when TikTok approves messages later.
  async function finishAccountOnly() {
    document.querySelector('.ui-stepper').style.display = 'none';
    document.querySelector('.setup-actions').style.display = 'none';
    document.querySelector('#requirements-list').hidden = providerConnected;
    if (!providerConnected || isLive) return;
    if (!api.isLocalPreview) {
      const result = await api.db.from('automation_channel_connections').update({settings:{channel,automatic_replies:false},status:'connected',connected_at:new Date().toISOString()}).eq('business_id',businessId).eq('channel_type',CHANNEL_TYPE).eq('status','connecting');
      if (result.error) return showError(api.displayError(result.error));
    }
    setConnected(true);
  }

  function validateStep(index) {
    if (index === 0 && !providerConnected) return showError(`Connect ${config.title.replace('Connect ', '')} first.`);
    if (index === 1 && !selectedAccount) return showError('Choose an account to continue.');
    errorBox.hidden = true;
    return true;
  }

  function renderReview() {
    const delay = document.querySelector('#reply-delay').selectedOptions[0].textContent;
    const items = [
      ['Channel', config.title.replace('Connect ', '')], ['Account', selectedAccount],
      ['AI replies', yesNo('#automatic-replies')], ['Reply speed', delay]
    ];
    document.querySelector('#connection-review').innerHTML = items.map(([label,value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');
    renderDmSwitch();
  }

  // Instagram only, once live: one switch to stop the AI answering messages while comments and comment automations
  // keep working (Instagram stays connected). It saves the same "Answer new messages" setting as the Replies step.
  function renderDmSwitch() {
    const row = document.querySelector('#dm-replies-row');
    if (!row) return;
    row.hidden = !(channel === 'instagram' && isLive && !editing);
    const on = checked('#automatic-replies');
    document.querySelector('#dm-replies-toggle').checked = on;
    document.querySelector('#dm-replies-help').textContent = on
      ? 'Turn off to use only comment automations. Instagram stays connected.'
      : 'Off: the AI does not answer messages. Comments and comment automations keep working.';
  }
  document.querySelector('#dm-replies-toggle')?.addEventListener('change', async event => {
    const toggle = event.target;
    const replies = document.querySelector('#automatic-replies');
    const before = replies.checked;
    replies.checked = toggle.checked;
    toggle.disabled = true;
    errorBox.hidden = true;
    ui.busy(toggle.checked ? 'Turning on AI replies…' : 'Turning off AI replies…');
    try { await saveDraftNow(); } catch (error) { showError(error?.message || 'Could not save. Please try again.'); }
    finally { ui.busy(false); toggle.disabled = false; }
    if (!errorBox.hidden) replies.checked = before;
    renderReview(); updateFooter();
  });

  async function saveDraft() {
    ui.busy(isLive ? 'Saving your changes…' : 'Going live…');
    try { await saveDraftNow(); } finally { ui.busy(false); }
  }
  async function saveDraftNow() {
    const draft = {channel,selected_account:selectedAccount,provider_connected:providerConnected,automatic_replies:checked('#automatic-replies'),reply_delay:Number(document.querySelector('#reply-delay').value),status:providerConnected?'connected':'draft'};
    if (!api.isLocalPreview) {
      const channelTypes = channel === 'instagram' ? ['instagram_dm','instagram_comments'] : [CHANNEL_TYPE];
      const result = await api.db.from('automation_channel_connections').update({settings:draft}).eq('business_id',businessId).in('channel_type',channelTypes);
      if (result.error) return showError(api.displayError(result.error));
      const activeType = CHANNEL_TYPE;
      const activation = await api.db.from('automation_channel_connections').update({status:'connected',connected_at:new Date().toISOString()}).eq('business_id',businessId).eq('channel_type',activeType);
      if (activation.error) return showError(api.displayError(activation.error));
    }
    try { localStorage.setItem(`hansora_${channel}_connection_preview`, JSON.stringify(draft)); } catch (_) {}
    const wasLive = isLive;
    document.querySelector('#connect-save-state').textContent = 'Live';
    setConnected(true);
    editing = false; renderReview(); updateFooter();
    ui.toast(wasLive ? 'Changes saved.' : `${config.title.replace('Connect ', '')} is live. Your AI employee is answering.`);
  }

  async function loadDraft() {
    if (!api.isLocalPreview) {
      const type = CHANNEL_TYPE;
      const result = await api.db.from('automation_channel_connections').select('status,connected_account_label,settings').eq('business_id',businessId).eq('channel_type',type).maybeSingle();
      if (result.error) return showError(api.displayError(result.error));
      if (['connecting','connected'].includes(result.data?.status)) {
        providerConnected = true; selectedAccount = result.data.connected_account_label || selectedAccount;
        if(result.data.connected_account_label){connectedAccount={name:String(result.data.connected_account_label).split(' · ')[0]||config.title.replace('Connect ',''),detail:result.data.connected_account_label,mark:ACCOUNT_MARK};renderAccounts();selectedAccount=result.data.connected_account_label;}
        markAuthorized();
        if (result.data.status === 'connected') { setConnected(true); document.querySelector('#connect-save-state').textContent = 'Live'; }
      }
      // Show the saved choices, so re-saving never resets them to the defaults.
      const saved = result.data?.settings || {};
      const replies = document.querySelector('#automatic-replies');
      if (replies && saved.automatic_replies !== undefined) replies.checked = saved.automatic_replies !== false;
      // Comments-only accounts have no business details yet, so the AI does not answer messages unless the owner turns it on.
      const mode = await api.db.from('automation_businesses').select('setup_mode').eq('id', businessId).maybeSingle();
      if (replies && !mode.error && mode.data?.setup_mode === 'comments') {
        if (saved.automatic_replies === undefined) replies.checked = false;
        const help = document.querySelector('#primary-reply-help');
        if (help) help.textContent = 'Off for comments only. Create your AI employee first so it knows your business.';
      }
      const delay = document.querySelector('#reply-delay');
      if (saved.reply_delay !== undefined && [...delay.options].some(option => option.value === String(saved.reply_delay))) delay.value = String(saved.reply_delay);
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(`hansora_${channel}_connection_preview`) || 'null');
      if (!saved) return;
      providerConnected = Boolean(saved.provider_connected);
      selectedAccount = saved.selected_account || selectedAccount;
      const account = [...document.querySelectorAll('input[name="connected_account"]')].find(input => input.value === selectedAccount);
      if (account) account.checked = true;
      ['automatic_replies'].forEach(key => {
        const input = document.querySelector(`#${key.replaceAll('_','-')}`); if (input) input.checked = saved[key] !== false;
      });
      if (saved.reply_delay !== undefined) document.querySelector('#reply-delay').value = String(saved.reply_delay);
      if (providerConnected) { markAuthorized(); setConnected(true); }
      document.querySelector('#connect-save-state').textContent = 'Saved draft loaded';
    } catch (_) {}
  }

  function setConnected(live) {
    document.querySelector('#channel-disconnect').hidden = false;
    if (channel === 'instagram') document.querySelector('#channel-diagnose').hidden = false;
    isLive = live;
    const badge = document.querySelector('#connection-state');
    badge.textContent = accountOnly ? 'Connected' : live ? 'Live' : 'Authorized';
    badge.classList.toggle('green', live); badge.classList.toggle('live', live); badge.classList.toggle('amber', !live && !accountOnly);
  }
  function markAuthorized() {
    const button = document.querySelector('#provider-connect');
    button.classList.add('connected');
    document.querySelector('.ui-wa-mode')?.setAttribute('hidden', '');
    document.querySelector('#provider-button-label').textContent = `${config.title.replace('Connect ', '')} connected`;
    document.querySelector('#provider-button-help').textContent = 'Continue to choose the account';
    if (!document.querySelector('#connection-state').classList.contains('green')) setConnected(false);
    updateFooter();
    if (channel === 'instagram') showInstagramProfile();
    else if (connectedAccount?.name) {
      document.querySelector('#provider-button-label').textContent = `Connected as ${connectedAccount.name}`;
      document.querySelector('#provider-button-help').textContent = 'To use another account, press Disconnect first.';
    }
  }
  // After Instagram is connected: show the account's photo and @username, so the owner sees it worked.
  // (A flag on the function, not a let: this runs during loadDraft, before later lines of this body.)
  async function showInstagramProfile() {
    if (showInstagramProfile.done || api.isLocalPreview) return;
    showInstagramProfile.done = true;
    try {
      const response = await api.authenticatedFetch('/.netlify/functions/automation-instagram-profile', {method:'POST', body:JSON.stringify({business_ids:[businessId]})});
      const profile = (await response.json().catch(() => ({})))?.profiles?.[businessId];
      if (!response.ok || !profile?.username) return;
      const button = document.querySelector('#provider-connect');
      if (/^https:\/\//i.test(profile.picture || '')) {
        const mark = document.querySelector('#provider-mark');
        mark.innerHTML = '';
        const img = document.createElement('img');
        img.className = 'ui-provider-photo'; img.alt = ''; img.referrerPolicy = 'no-referrer'; img.src = profile.picture;
        img.addEventListener('error', () => { mark.classList.remove('has-photo'); mark.innerHTML = ui.icon(config.providerMark); });
        mark.appendChild(img); mark.classList.add('has-photo');
      }
      document.querySelector('#provider-button-label').textContent = `Connected as @${profile.username}`;
      document.querySelector('#provider-button-help').textContent = `${profile.name ? `${profile.name} · ` : ''}All good. Press Continue.`;
      button.classList.add('just-connected');
    } catch (_) {}
  }
  // Shows what Meta itself reports for the connected account (webhook fields, latest DMs), for troubleshooting.
  document.querySelector('#channel-diagnose').addEventListener('click', async () => {
    const box = document.querySelector('#diagnose-result');
    box.hidden = false; box.textContent = 'Asking Meta…';
    try {
      const response = await api.authenticatedFetch('/.netlify/functions/automation-instagram-diagnose', {method:'POST', body:JSON.stringify({business_id:businessId})});
      box.textContent = JSON.stringify(await response.json().catch(() => ({ error: 'no_response' })), null, 2);
    } catch (_) { box.textContent = 'Could not reach Hansora. Please try again.'; }
  });
  document.querySelector('#channel-disconnect').addEventListener('click', async () => {
    const name = config.title.replace('Connect ', '');
    if (!confirm(`Disconnect ${name}? Your AI employee stops replying there and Hansora’s access is removed right away.`)) return;
    const disconnectButton = document.querySelector('#channel-disconnect');
    disconnectButton.disabled = true; disconnectButton.classList.add('is-busy'); disconnectButton.innerHTML = '<span class="ui-spinner" aria-hidden="true"></span>Disconnecting…';
    document.querySelector('#connect-save-state').textContent = `Disconnecting ${name}…`;
    if (!api.isLocalPreview) {
      try {
        const response = await api.authenticatedFetch('/.netlify/functions/automation-channel-disconnect', {method:'POST', body:JSON.stringify({business_id:businessId, channel})});
        if (!response.ok) throw new Error('disconnect_failed');
      } catch (_) {
        disconnectButton.disabled = false; disconnectButton.classList.remove('is-busy'); disconnectButton.textContent = 'Disconnect';
        return showError(`${name} could not be disconnected. Please try again.`);
      }
    }
    try { localStorage.removeItem(`hansora_${channel}_connection_preview`); } catch (_) {}
    window.HansoraUI.toast(`${name} disconnected`);
    setTimeout(() => {
      // Drop the one-time "just connected" markers from the address, or the reload shows the account as connected again.
      const clean = new URL(location.href);
      ['tiktok', 'authorized', 'account', 'reason'].forEach(key => clean.searchParams.delete(key));
      location.replace(clean.pathname + clean.search + clean.hash);
    }, 900);
  });
  function yesNo(selector) { return checked(selector) ? 'On' : 'Off'; }
  function checked(selector) { return document.querySelector(selector).checked; }
  function showError(message) { errorBox.textContent = message; errorBox.hidden = false; errorBox.scrollIntoView({behavior:'smooth',block:'center'}); return false; }
  function fail(message) { loading.hidden = true; workflow.hidden = true; showError(message); }
  function escapeHtml(value) { return String(value || '').replace(/[&<>'"]/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[character])); }

  // Telegram: open Hansora's bot (Start links the account), add it in Telegram Business → Chatbots; this page
  // checks every few seconds and continues by itself once Telegram reports the connection.
  let telegramPoll = null;
  async function beginTelegramConnect() {
    const button = document.querySelector('#provider-connect'); button.disabled = true; errorBox.hidden = true;
    document.querySelector('#connect-save-state').textContent = 'Preparing Telegram…';
    try {
      const response = await api.authenticatedFetch('/.netlify/functions/automation-telegram-connect', { method: 'POST', body: JSON.stringify({ business_id: businessId, action: 'start' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || result.error || 'telegram_connection_unavailable');
      let box = document.querySelector('#telegram-steps');
      if (!box) { box = document.createElement('div'); box.id = 'telegram-steps'; box.className = 'ui-channel-steps'; button.insertAdjacentElement('afterend', box); }
      box.innerHTML = `<ol><li data-step="open"><span><strong>Open the bot and press Start</strong><small>This links your Telegram account to this AI employee.</small></span><a class="ui-btn secondary sm" href="${escapeHtml(result.link)}" target="_blank" rel="noopener">Open @${escapeHtml(result.bot_username)}</a></li><li data-step="add"><span><strong>Add the bot in Telegram Business</strong><small>Telegram → Settings → Telegram Business → Chatbots → add @${escapeHtml(result.bot_username)}, choose which chats it may answer, and allow “Reply to messages”.</small></span></li><li data-step="done"><span><strong>Come back here</strong><small>This page notices it by itself.</small></span></li></ol><p class="ui-faint" id="telegram-wait">Waiting for Telegram…</p>`;
      window.open(result.link, '_blank', 'noopener');
      document.querySelector('#connect-save-state').textContent = 'Waiting for Telegram…';
      clearInterval(telegramPoll); let tries = 0;
      telegramPoll = setInterval(async () => {
        if (++tries > 200) { clearInterval(telegramPoll); button.disabled = false; return; }
        try {
          const statusResponse = await api.authenticatedFetch('/.netlify/functions/automation-telegram-connect', { method: 'POST', body: JSON.stringify({ business_id: businessId, action: 'status' }) });
          const status = await statusResponse.json().catch(() => ({}));
          if (status.linked) box.querySelector('[data-step="open"]')?.classList.add('done');
          const wait = document.querySelector('#telegram-wait');
          wait.classList.toggle('ui-alert', Boolean(status.premium_missing || status.in_use_by));
          if (status.in_use_by) wait.textContent = `This Telegram account is already connected to the AI employee “${status.in_use_by}”. One Telegram account answers for one AI employee. To use it here, open “${status.in_use_by}” → Channels → Telegram, press Disconnect, then press Connect here again.`;
          else if (status.premium_missing) wait.textContent = 'Your Telegram account does not have Telegram Premium. Telegram only lets an assistant answer for you with Telegram Business, which is part of Premium. Get it in Telegram → Settings → Telegram Premium, then press Start in the bot again.';
          else if (!status.step || status.step !== 'connected') wait.textContent = status.linked ? 'Step 1 done ✓ Now add the bot in Telegram Business → Chatbots…' : 'Waiting for Telegram…';
          if (status.step !== 'connected') return;
          clearInterval(telegramPoll);
          box.querySelectorAll('li').forEach(item => item.classList.add('done'));
          document.querySelector('#telegram-wait').textContent = status.error === 'telegram_reply_not_allowed' ? 'Connected – but in Telegram Business allow the bot to “Reply to messages”.' : 'Connected ✓';
          providerConnected = true; connectedAccount = { name: status.label || 'Telegram', detail: `${status.label || 'Telegram account'} · Telegram`, mark: 'TG' };
          renderAccounts(); markAuthorized(); button.disabled = false;
          document.querySelector('#connect-save-state').textContent = 'Telegram connected · review settings to go live';
        } catch (_) {}
      }, 3000);
    } catch (error) { button.disabled = false; showError(api.displayError(error)); }
  }

  // Messenger: the Facebook window shares the owner's Pages; the owner picks one (automatic when there is only one).
  // TikTok: Hansora's server prepares TikTok's sign-in page; TikTok sends the owner back to this page afterwards.
  async function beginTikTokConnect() {
    const button = document.querySelector('#provider-connect'); button.disabled = true;
    document.querySelector('#connect-save-state').textContent = 'Opening TikTok…';
    try {
      const response = await api.authenticatedFetch('/.netlify/functions/automation-tiktok-connect', { method: 'POST', body: JSON.stringify({ business_id: businessId }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.url) throw new Error(result.message || result.error || 'tiktok_connection_unavailable');
      location.assign(result.url);
    } catch (error) { button.disabled = false; document.querySelector('#connect-save-state').textContent = 'Not connected yet'; showError(api.displayError(error)); }
  }

  async function beginMessengerConnect() {
    const button = document.querySelector('#provider-connect'); button.disabled = true; errorBox.hidden = true;
    document.querySelector('#connect-save-state').textContent = 'Preparing Facebook…';
    try {
      const response = await api.authenticatedFetch('/.netlify/functions/automation-messenger-connect', { method: 'POST', body: JSON.stringify({ business_id: businessId, action: 'config' }) });
      const settings = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(settings.message || settings.error || 'messenger_connection_unavailable');
      await loadFacebookSdk(settings.app_id, settings.graph_version);
      window.FB.login(login => {
        if (login?.authResponse?.code) loadMessengerPages(String(login.authResponse.code)).catch(error => { button.disabled = false; showError(api.displayError(error)); });
        else { button.disabled = false; showError('Facebook authorization was not completed.'); }
      }, { config_id: settings.configuration_id, response_type: 'code', override_default_response_type: true });
    } catch (error) { button.disabled = false; showError(api.displayError(error)); }
  }
  async function loadMessengerPages(code) {
    document.querySelector('#connect-save-state').textContent = 'Reading your Pages…';
    const response = await api.authenticatedFetch('/.netlify/functions/automation-messenger-connect', { method: 'POST', body: JSON.stringify({ business_id: businessId, action: 'pages', code }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || result.error || 'messenger_pages_failed');
    const pages = result.pages || [];
    if (pages.length === 1) return selectMessengerPage(pages[0].id);
    let box = document.querySelector('#messenger-pages');
    if (!box) { box = document.createElement('div'); box.id = 'messenger-pages'; box.className = 'ui-channel-steps'; document.querySelector('#provider-connect').insertAdjacentElement('afterend', box); }
    box.innerHTML = `<p><strong>Which Page should your AI employee answer for?</strong></p>${pages.map((page, index) => `<label class="ui-option"><input type="radio" name="messenger_page" value="${escapeHtml(page.id)}"${index === 0 ? ' checked' : ''}><span class="ui-option-main"><strong>${escapeHtml(page.name)}</strong><small>${page.can_message ? 'Facebook Page' : 'You may not have messaging rights on this Page'}</small></span></label>`).join('')}<button class="ui-btn primary sm" type="button" id="messenger-use-page">Use this Page</button>`;
    box.querySelector('#messenger-use-page').addEventListener('click', () => { const chosen = box.querySelector('input[name="messenger_page"]:checked'); if (chosen) selectMessengerPage(chosen.value).catch(error => showError(api.displayError(error))); });
    document.querySelector('#connect-save-state').textContent = 'Choose your Page';
  }
  async function selectMessengerPage(pageId) {
    document.querySelector('#connect-save-state').textContent = 'Connecting your Page…';
    const response = await api.authenticatedFetch('/.netlify/functions/automation-messenger-connect', { method: 'POST', body: JSON.stringify({ business_id: businessId, action: 'select', page_id: pageId }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || result.error || 'messenger_connect_failed');
    document.querySelector('#messenger-pages')?.remove();
    providerConnected = true; connectedAccount = { name: result.account.label, detail: `${result.account.label} · Facebook Page`, mark: 'FB' };
    renderAccounts(); markAuthorized(); document.querySelector('#provider-connect').disabled = false;
    document.querySelector('#connect-save-state').textContent = 'Page connected · review settings to go live';
  }

  // Safari (Mac and iPhone) only opens a popup during the click itself; anything awaited first makes it block
  // Meta's window silently. So Meta's script and settings load when the page opens, and the click opens the window
  // straight away.
  let waPrep=null,waSettings=null;
  function prepareWhatsApp(){
    if(!waPrep){
      waPrep=(async()=>{
        const response=await api.authenticatedFetch('/.netlify/functions/automation-whatsapp-start',{method:'POST',body:JSON.stringify({business_id:businessId})});
        const settings=await response.json().catch(()=>({}));
        if(settings.error==='missing_meta_whatsapp_configuration_id')return{missing:true};
        if(!response.ok)throw new Error(settings.error||'whatsapp_connection_unavailable');
        await loadFacebookSdk(settings.app_id,settings.graph_version);
        waSettings=settings;return settings;
      })();
      waPrep.catch(()=>{waPrep=null});
    }
    return waPrep;
  }
  async function beginWhatsAppSignup(){
    const button=document.querySelector('#provider-connect');errorBox.hidden=true;
    if(!waSettings){
      // Not ready yet (slow network): get ready, then ask for one more click so the browser allows the window.
      button.disabled=true;document.querySelector('#connect-save-state').textContent='Preparing WhatsApp Embedded Signup…';
      try{
        const ready=await prepareWhatsApp();
        button.disabled=false;
        if(ready?.missing){document.querySelector('#connect-save-state').textContent='Not connected yet';document.querySelector('#whatsapp-token').hidden=false;return showError('WhatsApp sign-up through Meta is not switched on yet. For testing, use “Testing: connect with a token” below.');}
        document.querySelector('#connect-save-state').textContent='Ready – click Connect to open Meta’s window';
      }catch(error){button.disabled=false;document.querySelector('#connect-save-state').textContent='Not connected yet';showError(api.displayError(error));}
      return;
    }
    button.disabled=true;document.querySelector('#connect-save-state').textContent='Meta’s window is open – finish the steps there';
    try{
      const settings=waSettings;
      // Embedded Signup v5 (Meta retired v2/v3 on Oct 15, 2026): connecting an existing WhatsApp Business app number
      // (coexistence: it keeps working in the app on the owner's phone) is offered by default. Whether the owner chose it
      // comes back in the finish message, so a brand-new number is still registered for Cloud API.
      const session={code:'',wabaId:'',phoneNumberId:'',finished:false,submitted:false,coexistence:false};
      const complete=async()=>{
        const coexistence=session.coexistence;if(session.submitted||!session.code||!session.wabaId||!(session.phoneNumberId||(coexistence&&session.finished)))return;session.submitted=true;
        document.querySelector('#connect-save-state').textContent='Securing the selected WhatsApp number…';
        const connect=await api.authenticatedFetch('/.netlify/functions/automation-whatsapp-connect',{method:'POST',body:JSON.stringify({business_id:businessId,code:session.code,waba_id:session.wabaId,phone_number_id:session.phoneNumberId||undefined,coexistence})});
        const result=await connect.json().catch(()=>({}));window.removeEventListener('message',listener);
        if(connect.status===409&&result.error==='whatsapp_pin_required')return askForPin(session.phoneNumberId);
        if(!connect.ok)throw new Error(result.error||'whatsapp_connection_failed');
        whatsAppConnected(result,result.account?.phone_number_id||session.phoneNumberId);
      };
      const listener=event=>{
        let origin;try{origin=new URL(event.origin)}catch(_){return}if(!(origin.hostname==='facebook.com'||origin.hostname.endsWith('.facebook.com')))return;
        let data=event.data;try{if(typeof data==='string')data=JSON.parse(data)}catch(_){return}
        if(data?.type!=='WA_EMBEDDED_SIGNUP')return;if(['FINISH','FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING','FINISH_ONLY_WABA'].includes(data.event)){session.finished=true;const info=data.data||{};session.coexistence=data.event==='FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'||info.is_on_biz_app===true;session.wabaId=String(info.waba_id||(Array.isArray(info.messaging_account_ids)?info.messaging_account_ids[0]:'')||(Array.isArray(info.waba_ids)?info.waba_ids[0]:'')||'');session.phoneNumberId=String(data.data?.phone_number_id||'');complete().catch(handleSignupError);}if(['CANCEL','ERROR'].includes(data.event)){window.removeEventListener('message',listener);button.disabled=false;showError(data.event==='CANCEL'?'WhatsApp authorization was cancelled.':'WhatsApp authorization could not be completed.');}
      };
      // Phones: open Meta's window in this tab and come back here (see waReturn at the top).
      if(phoneBrowser()){
        const state=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
        try{localStorage.setItem(WA_REDIRECT_KEY,JSON.stringify({state,business:businessId,at:Date.now()}));}catch(_){}
        const url=new URL(`https://www.facebook.com/${settings.graph_version}/dialog/oauth`);
        url.search=new URLSearchParams({client_id:settings.app_id,redirect_uri:WA_REDIRECT_URI,state,config_id:settings.configuration_id,response_type:'code',override_default_response_type:'true',extras:JSON.stringify({setup:{},version:'v5'})}).toString();
        location.assign(url.toString());
        return;
      }
      window.addEventListener('message',listener);
      window.FB.login(login=>{if(login?.authResponse?.code){session.code=String(login.authResponse.code);complete().catch(handleSignupError)}else{window.removeEventListener('message',listener);button.disabled=false;showError('WhatsApp authorization was not completed.')}},{config_id:settings.configuration_id,response_type:'code',override_default_response_type:true,extras:{setup:{},version:'v5'}});
      function handleSignupError(error){window.removeEventListener('message',listener);button.disabled=false;session.submitted=false;showError(api.displayError(error));}
    }catch(error){button.disabled=false;showError(api.displayError(error));}
  }

  // Testing path: connect Meta's test number (or a System User token) without the Embedded Signup popup.
  if (channel === 'whatsapp') {
    // The number stays in the owner's WhatsApp Business app (coexistence); no separate Hansora-only number.
    // Owners on normal WhatsApp do not know that only the WhatsApp Business app can be connected (Meta's rule), so say it first.
    document.querySelector('#provider-connect')?.insertAdjacentHTML('beforebegin', `<div class="ui-wa-mode ui-wa-note" style="display:grid;gap:10px">
      <strong>Your number must be in the WhatsApp Business app</strong>
      <small>Meta lets apps connect only to <b>WhatsApp Business</b>, not normal WhatsApp – the same for every AI tool. WhatsApp Business is free, by Meta, on iPhone and Android.</small>
      <ol style="margin:0;padding-left:20px;display:grid;gap:6px;font-size:13px;line-height:1.45;color:var(--text-2)">
        <li><b>On normal WhatsApp?</b> Install WhatsApp Business on your phone (<a class="ui-link" href="https://apps.apple.com/app/whatsapp-business/id1386412706" target="_blank" rel="noopener">iPhone</a> · <a class="ui-link" href="https://play.google.com/store/apps/details?id=com.whatsapp.w4b" target="_blank" rel="noopener">Android</a>), enter the same number and tap <b>Transfer</b>: your chats come with you. Takes about 2 minutes.</li>
        <li>Click <b>Connect</b> below. In Meta's window, type the number you use in WhatsApp Business (pick your country code first). Meta recognises it and keeps it in your app. No website? Use your Instagram or Facebook page link when Meta asks for one.</li>
        <li>Meta shows a QR code: scan it with WhatsApp Business on your phone and share your chats when asked.</li>
      </ol>
      <small>You keep using WhatsApp Business on your phone and can text customers yourself any time. Your AI employee answers too, and steps back in a chat when you write from the phone.</small>
      <small><button class="ui-link" type="button" data-need-help="WhatsApp connection" style="background:none;border:0;padding:0;font:inherit;cursor:pointer">Need help connecting? We'll do it with you.</button></small>
    </div>`);
    // The token option is only for testing: it is shown while Meta's WhatsApp sign-up (Embedded Signup) is not
    // configured yet, and disappears for everyone once it is.
    if (api.isLocalPreview) document.querySelector('#whatsapp-token').hidden = false;
    else prepareWhatsApp().then(ready => { document.querySelector('#whatsapp-token').hidden = !ready?.missing; }).catch(() => {});
    if (waReturn && waReturn.business === businessId) finishWhatsAppReturn();
    document.querySelector('#whatsapp-token-form').addEventListener('submit', async event => {
      event.preventDefault(); errorBox.hidden = true;
      const phoneNumberId = document.querySelector('#wa-token-phone').value.trim(), wabaId = document.querySelector('#wa-token-waba').value.trim(), accessToken = document.querySelector('#wa-token-value').value.trim();
      const submit = event.target.querySelector('button'); submit.disabled = true; document.querySelector('#connect-save-state').textContent = 'Checking the number with Meta…';
      try {
        const response = await api.authenticatedFetch('/.netlify/functions/automation-whatsapp-connect', {method:'POST', body:JSON.stringify({business_id:businessId, phone_number_id:phoneNumberId, waba_id:wabaId, access_token:accessToken})});
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'whatsapp_connection_failed');
        document.querySelector('#wa-token-value').value = '';
        document.querySelector('#whatsapp-token').open = false;
        whatsAppConnected(result, phoneNumberId);
      } catch (error) { showError(api.displayError(error)); }
      finally { submit.disabled = false; }
    });
  }

  function phoneBrowser(){return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent));}
  // Back from Meta's window on a phone: finish the connection with the code it sent.
  async function finishWhatsAppReturn(){
    const button=document.querySelector('#provider-connect');errorBox.hidden=true;
    if(!waReturn.code){document.querySelector('#connect-save-state').textContent='Not connected yet';return showError('WhatsApp authorization was not completed.');}
    if(button)button.disabled=true;document.querySelector('#connect-save-state').textContent='Securing the selected WhatsApp number…';
    try{
      const response=await api.authenticatedFetch('/.netlify/functions/automation-whatsapp-connect',{method:'POST',body:JSON.stringify({business_id:businessId,code:waReturn.code,redirect_uri:WA_REDIRECT_URI})});
      const result=await response.json().catch(()=>({}));
      if(response.status===409&&result.error==='whatsapp_pin_required'&&result.phone_number_id){if(button)button.disabled=false;return askForPin(result.phone_number_id);}
      if(!response.ok)throw new Error(result.error||'whatsapp_connection_failed');
      whatsAppConnected(result,result.account?.phone_number_id||'');
    }catch(error){if(button)button.disabled=false;document.querySelector('#connect-save-state').textContent='Not connected yet';showError(api.displayError(error));}
  }

  function whatsAppConnected(result,phoneNumberId){
    const button=document.querySelector('#provider-connect');
    const label=result.account?.label||phoneNumberId;connectedAccount={name:result.account?.verified_name||'WhatsApp Business',detail:label,mark:'WA'};renderAccounts();selectedAccount=label;providerConnected=true;highestUnlocked=3;
    document.querySelector('#whatsapp-pin').hidden=true;button.disabled=false;markAuthorized();document.querySelector('#connect-save-state').textContent='WhatsApp number authorized · review settings to activate';showStep(1);
  }

  // The number already uses WhatsApp two-step verification; registration needs the owner's PIN.
  function askForPin(phoneNumberId){
    const form=document.querySelector('#whatsapp-pin'),input=document.querySelector('#whatsapp-pin-input');
    form.hidden=false;input.value='';input.focus();document.querySelector('#connect-save-state').textContent='Number authorized · PIN needed to activate';
    form.onsubmit=async event=>{
      event.preventDefault();errorBox.hidden=true;
      const pin=input.value.trim();if(!/^\d{6}$/.test(pin))return showError('Enter the 6-digit two-step verification PIN.');
      const submit=form.querySelector('button');submit.disabled=true;document.querySelector('#connect-save-state').textContent='Activating the WhatsApp number…';
      try{
        const response=await api.authenticatedFetch('/.netlify/functions/automation-whatsapp-connect',{method:'POST',body:JSON.stringify({business_id:businessId,phone_number_id:phoneNumberId,pin})});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.error==='whatsapp_pin_incorrect'?'That PIN was not accepted. Check it in WhatsApp Manager and try again.':result.error||'whatsapp_connection_failed');
        whatsAppConnected(result,phoneNumberId);
      }catch(error){showError(api.displayError(error));}
      finally{submit.disabled=false;}
    };
  }

  function loadFacebookSdk(appId,version){
    if(window.FB){window.FB.init({appId,cookie:true,xfbml:false,version});return Promise.resolve()}
    return new Promise((resolve,reject)=>{window.fbAsyncInit=()=>{window.FB.init({appId,cookie:true,xfbml:false,version});resolve()};const existing=document.querySelector('#facebook-jssdk');if(existing)return;const script=document.createElement('script');script.id='facebook-jssdk';script.async=true;script.defer=true;script.crossOrigin='anonymous';script.src='https://connect.facebook.net/en_US/sdk.js';script.onerror=()=>reject(new Error('facebook_sdk_unavailable'));document.head.appendChild(script)});
  }
})();
