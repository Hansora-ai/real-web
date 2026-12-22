(function () {
  'use strict';

  const SUPABASE_URL = 'https://qmaealblegvcwodlmeht.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtYWVhbGJsZWd2Y3dvZGxtZWh0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTg2MjkzNzMsImV4cCI6MjA3NDIwNTM3M30.bUV6W0zBtkd_6gtfPGBSpskybUmpLC-1znljoDpYy4c';
  const LOGO_URL = 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/Untitled%20design%20(23).png';
  const CACHE_PREFIX = 'hansora.header.';
  const AFFILIATE_REF_KEY = 'hansora_affiliate_ref';
  const AFFILIATE_PENDING_KEY = 'hansora_pending_affiliate_ref';
  const AFFILIATE_DONE_PREFIX = 'hansora_affiliate_registered.';
  const AFFILIATE_COOKIE_NAME = 'hansora_affiliate_ref';
  const AFFILIATE_REF_MAX_AGE = 60 * 60 * 24 * 30;
  const SIGNUP_OFFER_DELAY_MS = 3 * 60 * 1000;
  const SIGNUP_OFFER_PENDING_PREFIX = 'hansora_signup_offer_pending.';
  const SIGNUP_OFFER_DISMISSED_PREFIX = 'hansora_signup_offer_dismissed.';
  const SIGNUP_OFFER_OAUTH_STARTED_KEY = 'hansora_signup_offer_oauth_started_at';
  const SIGNUP_OFFER_URL = '/pricing.html?offer_popup=1';
  const AI_COURSE_ORIGIN_KEY = 'hansora.ai_course.origin.v2';
  const AI_COURSE_PENDING_ORIGIN_KEY = 'hansora.ai_course.pending_origin.v2';
  const AI_COURSE_SKIP_CAPTURE_KEY = 'hansora.ai_course.skip_next_capture';
  const SIGNUP_ATTRIBUTION_PENDING_KEY = 'hansora.signup_attribution.pending.v1';
  const SIGNUP_ATTRIBUTION_MAX_AGE_MS = 6 * 60 * 60 * 1000;
  const CAMPAIGN_ATTRIBUTION_KEY = 'hansora.campaign_attribution.v1';
  const CAMPAIGN_ATTRIBUTION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
  const AUTH_FUNNEL_PENDING_KEY = 'hansora.auth_funnel.pending.v1';
  const AUTH_FUNNEL_VISITOR_KEY = 'hansora.auth_funnel.visitor.v1';
  const AUTH_FUNNEL_MAX_AGE_MS = 30 * 60 * 1000;
  const COURSE_AUTH_RETURN_KEY = 'hansora.course.auth_return.v1';
  const COURSE_AUTH_RETURN_MAX_AGE_MS = 6 * 60 * 60 * 1000;
  const EMAIL_VERIFICATION_PENDING_KEY = 'hansora.email_verification.pending.v1';
  const EMAIL_VERIFICATION_MAX_AGE_MS = 15 * 60 * 1000;
  const PASSWORD_RECOVERY_PENDING_KEY = 'hansora.password_recovery.pending.v1';
  const PASSWORD_RECOVERY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
  const REGISTRATION_COMPLETED_EVENT_PREFIX = 'hansora.registration.completedEvent.';
  const AUTH_CALLBACK_SEARCH_SNAPSHOT = window.location.search || '';
  const AUTH_CALLBACK_HASH_SNAPSHOT = window.location.hash || '';
  const AUTH_CALLBACK_REFERRER_SNAPSHOT = document.referrer || '';
  const TELEGRAM_OAUTH_STARTED_KEY = 'hansora.telegram_oauth.started.v1';
  const MCP_AUTH_RETURN_KEY = 'hansora.mcp.auth_return.v1';
  const MCP_AUTH_RETURN_MAX_AGE_MS = 15 * 60 * 1000;
  let aiCourseOriginCaptureDone = false;
  const GROK_VIDEO_CREDIT_THRESHOLD = 4;
  const SUBSCRIPTION_CACHE_MS = 60 * 1000;
  const SUBSCRIPTION_PLAN_RULES = {
    premium_monthly: [
      { key: 'nano-banana-2-lite', label: 'Nano Banana 2 Lite', type: 'image', models: ['nano-banana-2-lite', 'nano banana 2 lite'] },
      { key: 'nano-banana-2:1k', label: 'Nano Banana 2', type: 'image', models: ['nano-banana-2', 'nano banana 2'], qualities: ['1k'] },
      { key: 'z-image', label: 'Z Image', type: 'image', models: ['z-image', 'z image'] },
      { key: 'gpt-image-2:1k', label: 'GPT Image 2', type: 'image', models: ['gpt-image-2', 'gpt image 2'], qualities: ['1k'] },
      { key: 'seedream-5-lite', label: 'Seedream 5.0 Lite', type: 'image', models: ['seedream-5-lite', 'seedream 5 lite', 'seedream 5.0 lite'] },
      { key: 'grok-image', label: 'Grok Image', type: 'image', models: ['grok-image', 'grok image'] },
      { key: 'qwen-2', label: 'Qwen 2', type: 'image', models: ['qwen-2', 'qwen 2'] },
      { key: 'grok-video:6s', label: 'Grok Video', type: 'video', models: ['grok-video', 'grok video', 'grok'], durations: [6] }
    ],
    pro_monthly: [
      { key: 'nano-banana-2-lite', label: 'Nano Banana 2 Lite', type: 'image', models: ['nano-banana-2-lite', 'nano banana 2 lite'] },
      { key: 'nano-banana-2:1k', label: 'Nano Banana 2', type: 'image', models: ['nano-banana-2', 'nano banana 2'], qualities: ['1k'] },
      { key: 'z-image', label: 'Z Image', type: 'image', models: ['z-image', 'z image'] },
      { key: 'gpt-image-2:1k', label: 'GPT Image 2', type: 'image', models: ['gpt-image-2', 'gpt image 2'], qualities: ['1k'] },
      { key: 'seedream-5-lite', label: 'Seedream 5.0 Lite', type: 'image', models: ['seedream-5-lite', 'seedream 5 lite', 'seedream 5.0 lite'] },
      { key: 'grok-image', label: 'Grok Image', type: 'image', models: ['grok-image', 'grok image'] },
      { key: 'qwen-2', label: 'Qwen 2', type: 'image', models: ['qwen-2', 'qwen 2'] },
      { key: 'grok-video:6s', label: 'Grok Video', type: 'video', models: ['grok-video', 'grok video', 'grok'], durations: [6] },
      { key: 'veo-3-1-lite:720p:8s', label: 'Veo 3.1 Lite', type: 'video', models: ['veo31-lite', 'veo3_lite', 'veo-3-1-lite', 'veo 3.1 lite'], resolutions: ['720p'], durations: [8] }
    ],
    pro_max_monthly: [
      { key: 'nano-banana-2-lite', label: 'Nano Banana 2 Lite', type: 'image', models: ['nano-banana-2-lite', 'nano banana 2 lite'] },
      { key: 'nano-banana-2:1k', label: 'Nano Banana 2', type: 'image', models: ['nano-banana-2', 'nano banana 2'], qualities: ['1k'] },
      { key: 'nano-banana-2:2k', label: 'Nano Banana 2', type: 'image', models: ['nano-banana-2', 'nano banana 2'], qualities: ['2k'] },
      { key: 'z-image', label: 'Z Image', type: 'image', models: ['z-image', 'z image'] },
      { key: 'gpt-image-2:1k', label: 'GPT Image 2', type: 'image', models: ['gpt-image-2', 'gpt image 2'], qualities: ['1k'] },
      { key: 'gpt-image-2:2k', label: 'GPT Image 2', type: 'image', models: ['gpt-image-2', 'gpt image 2'], qualities: ['2k'] },
      { key: 'seedream-5-lite', label: 'Seedream 5.0 Lite', type: 'image', models: ['seedream-5-lite', 'seedream 5 lite', 'seedream 5.0 lite'] },
      { key: 'grok-image', label: 'Grok Image', type: 'image', models: ['grok-image', 'grok image'] },
      { key: 'qwen-2', label: 'Qwen 2', type: 'image', models: ['qwen-2', 'qwen 2'] },
      { key: 'wan-2-7-image', label: 'Wan 2.7 Image', type: 'image', models: ['wan-2-7', 'wan 2.7', 'wan-2-7-image', 'wan 2.7 image'] },
      { key: 'grok-video:6s', label: 'Grok Video', type: 'video', models: ['grok-video', 'grok video', 'grok'], durations: [6] },
      { key: 'veo-3-1-lite:720p:8s', label: 'Veo 3.1 Lite', type: 'video', models: ['veo31-lite', 'veo3_lite', 'veo-3-1-lite', 'veo 3.1 lite'], resolutions: ['720p'], durations: [8] },
      { key: 'veo-3-1-lite:1080p:8s', label: 'Veo 3.1 Lite', type: 'video', models: ['veo31-lite', 'veo3_lite', 'veo-3-1-lite', 'veo 3.1 lite'], resolutions: ['1080p'], durations: [8] },
      { key: 'kling-2-5-turbo:1080p:5s', label: 'Kling 2.5 Turbo', type: 'video', models: ['kling-2-5-turbo', 'kling 2.5 turbo'], resolutions: ['1080p'], durations: [5] }
    ]
  };

  function ensureI18nRuntime() {
    if (window.HansoraI18n || document.querySelector('script[data-hansora-i18n]')) return;
    const script = document.createElement('script');
    script.src = '/i18n.js';
    script.defer = true;
    script.dataset.hansoraI18n = '1';
    document.head.appendChild(script);
  }

  function loadSalesAgentWidget() {
    if (window.top !== window.self || new URLSearchParams(location.search).get('offer_popup') === '1') return;
    const path = String(location.pathname || '').toLowerCase();
    if (/\/(?:login|russian-payment-success)(?:\.html)?\/?$/.test(path)) return;
    if (document.body && document.body.dataset.automationPage) return;
    if (!document.querySelector('link[data-hansora-sales-agent]')) {
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.href = '/sales-agent.css?v=20261013';
      style.dataset.hansoraSalesAgent = '1';
      document.head.appendChild(style);
    }
    if (!document.querySelector('script[data-hansora-sales-agent]')) {
      const script = document.createElement('script');
      script.src = '/sales-agent.js?v=20260915.5';
      script.defer = true;
      script.dataset.hansoraSalesAgent = '1';
      document.head.appendChild(script);
    }
  }

  const LANGUAGE_STORAGE_KEY = 'hansora.language.v1';
  const REGISTRATION_LANGUAGE_CHOICE_KEY = 'hansora.registration.languageChoiceRequired.v1';
  const REGISTRATION_LANGUAGE_COMPLETED_PREFIX = 'hansora.registration.languageChoiceCompleted.';
  const REGISTRATION_LANGUAGE_CHOICE_EVENT = 'hansora:registration-language-choice-required';
  const LANGUAGE_SUFFIX = { en: '', hy: '_arm', ru: '_ru' };
  const LANGUAGE_META = {
    en: { name: 'English', flag: '🇬🇧', htmlLang: 'en' },
    hy: { name: 'Հայերեն', flag: '🇦🇲', htmlLang: 'hy' },
    ru: { name: 'Русский', flag: '🇷🇺', htmlLang: 'ru' }
  };

  function detectPageLanguage() {
    let pathname = '';
    try { pathname = decodeURIComponent(location.pathname || ''); } catch (_) { pathname = location.pathname || ''; }
    if (/(?:_arm\.html|\/course_arm\/?$)/i.test(pathname)) return 'hy';
    if (/(?:_ru\.html|\/course_ru\/?$)/i.test(pathname)) return 'ru';
    const declared = String(document.documentElement.lang || '').toLowerCase();
    if (declared === 'hy' || declared.indexOf('hy-') === 0) return 'hy';
    if (declared === 'ru' || declared.indexOf('ru-') === 0) return 'ru';
    return 'en';
  }

  const CURRENT_LANGUAGE = detectPageLanguage();

  const FEEDBACK_LABEL = { en: 'Feedback', ru: 'Обратная связь', hy: 'Կարծիք հայտնել' };

  const HEADER_COPY = {
    en: {
      home: 'HANSORA AI home', primaryNav: 'Primary navigation', image: 'Image', imageMenu: 'Image tools and models', imageSection: 'Image models and tools',
      video: 'Video', videoMenu: 'Video models', features: 'Features', featureMenu: 'Feature tools', imageTools: 'Image tools', videoAudioTools: 'Video and audio tools',
      audio: 'Audio', audioTools: 'Audio tools', trend: 'Trend', automation: 'Automation', chatgptPlugin: 'ChatGPT Plugin', chatgptPluginFull: 'ChatGPT Plugin', pricing: 'Pricing', pricingAria: 'Pricing, 30% off', discount: '30% OFF', login: 'Login', openAccount: 'Open account menu',
      startCreating: 'Start creating', profile: 'Profile', history: 'History', credits: 'Credits', aiCourse: 'AI Course', logout: 'Logout', language: 'Language',
      closeCourse: 'Close course selection', courseEyebrow: 'Hansora AI Course', courseTitle: 'Choose your course language', courseIntro: 'Select the language in which you would like to study.',
      closeLanguage: 'Close language selection', languageEyebrow: 'Hansora language', languageTitle: 'Choose website language', languageIntro: 'Select the language for this page and every Hansora menu and popup.', current: 'Current',
      logIn: 'Log in', createAccount: 'Create your account', google: 'Continue with Google', telegram: 'Continue with Telegram', secureAuth: 'Continue securely with Google, Apple, or email and password.',
      or: 'or', email: 'Email', password: 'Password', signUp: 'Sign up', analyticsAria: 'Analytics preferences', analyticsQuestion: 'Allow anonymous analytics?', analyticsNotice: 'We use anonymous analytics. Reject to stop.',
      reject: 'Reject', acceptAnalytics: 'Accept analytics', continue: 'Continue', telegramFailure: 'Telegram login was not completed', telegramCancelled: 'Telegram login was cancelled or not completed. Please try again.',
      creatorOffer: 'Creator discount offer', pricingOffer: 'Hansora pricing offer', closeOffer: 'Close offer', openingGoogle: 'Opening Google login…', googleFailed: 'Google login failed.',
      openingTelegram: 'Opening Telegram login…', tryAgain: 'Please try again.', enterCredentials: 'Enter email & password.', signingIn: 'Signing in…', loginFailed: 'Login failed.', notLoggedIn: 'Not logged in', notEnoughCredits: 'Not enough credits', getCredits: 'Get credits', getCreditsAria: 'You have 0 credits. Get credits', outOfCreditsTitle: 'You’re out of credits', outOfCreditsText: 'Top up to keep creating. Credits never expire.', starterCta: 'Get {credits} credits for {price}', seePacks: 'Choose a credit pack',
      emailPassword: 'Email & password', orEmail: 'OR', backToOptions: 'Back to options', repeatPassword: 'Repeat password', haveAccount: 'Already have an account? Log in', needAccount: 'New here? Sign up', createAccountButton: 'Create account', creatingAccount: 'Creating account…', passwordsDoNotMatch: 'Passwords do not match.', passwordTooShort: 'Password must contain at least 6 characters.', invalidEmail: 'Enter a valid email address.', invalidCredentials: 'Email or password is incorrect.', emailMayExist: 'This email may already have an account. Try logging in or use a different email.', verifyTitle: 'Check your inbox', verificationSent: 'Enter the verification code sent to', verificationCode: '6-digit code', verifyCode: 'Verify and continue', verifyingCode: 'Verifying code…', resendCode: 'Resend code', codeResent: 'A new verification code was sent.', signupFailed: 'Could not create the account.', verificationFailed: 'The verification code is invalid or expired.', emailNotConfirmed: 'Verify your email before logging in.',
      forgotPassword: 'Forgot password?', recoveryEmailTitle: 'Recover your password', recoveryEmailInstructions: 'Enter the email address used for your Hansora account.', sendRecoveryEmail: 'Send recovery email', sendingRecoveryEmail: 'Sending recovery email…', recoveryEmailSent: 'If an account exists for this email, a recovery link has been sent.', recoveryFailed: 'Could not send the recovery email. Please try again.', backToLogin: 'Back to login', resetPasswordTitle: 'Create a new password', recoveryInstructions: 'Enter and confirm your new password.', newPassword: 'New password', repeatNewPassword: 'Repeat new password', updatePassword: 'Update password', updatingPassword: 'Updating password…', passwordUpdated: 'Your password has been updated. You can continue using Hansora.', showPassword: 'Show password', hidePassword: 'Hide password'
    },
    hy: {
      home: 'HANSORA AI գլխավոր էջ', primaryNav: 'Հիմնական նավիգացիա', image: 'Պատկեր', imageMenu: 'Պատկերի գործիքներ և մոդելներ', imageSection: 'Պատկերի մոդելներ և գործիքներ',
      video: 'Տեսանյութ', videoMenu: 'Տեսանյութի մոդելներ', features: 'Գործիքներ', featureMenu: 'Լրացուցիչ գործիքներ', imageTools: 'Պատկերի գործիքներ', videoAudioTools: 'Տեսանյութի և ձայնի գործիքներ',
      audio: 'Ձայն', audioTools: 'Ձայնային գործիքներ', trend: 'Թրենդ', automation: 'Automation', chatgptPlugin: 'ChatGPT Plugin', chatgptPluginFull: 'ChatGPT պլագին', pricing: 'Գներ', pricingAria: 'Գներ՝ 30% զեղչով', discount: '30% ԶԵՂՉ', login: 'Մուտք', openAccount: 'Բացել հաշվի ընտրացանկը',
      startCreating: 'Սկսել ստեղծել', profile: 'Պրոֆիլ', history: 'Պատմություն', credits: 'Կրեդիտներ', aiCourse: 'AI դասընթաց', logout: 'Դուրս գալ', language: 'Լեզու',
      closeCourse: 'Փակել դասընթացի լեզվի ընտրությունը', courseEyebrow: 'Hansora AI դասընթաց', courseTitle: 'Ընտրեք դասընթացի լեզուն', courseIntro: 'Ընտրեք, թե որ լեզվով եք ցանկանում սովորել։',
      closeLanguage: 'Փակել լեզվի ընտրությունը', languageEyebrow: 'Hansora-ի լեզու', languageTitle: 'Ընտրեք կայքի լեզուն', languageIntro: 'Ընտրեք այս էջի, Hansora-ի ընտրացանկերի և պատուհանների լեզուն։', current: 'Ընտրված',
      logIn: 'Մուտք գործել', createAccount: 'Ստեղծեք ձեր հաշիվը', google: 'Շարունակել Google-ով', telegram: 'Շարունակել Telegram-ով', secureAuth: 'Անվտանգ շարունակեք Google-ով, Telegram-ով կամ էլփոստով և գաղտնաբառով։',
      or: 'կամ', email: 'Էլփոստ', password: 'Գաղտնաբառ', signUp: 'Գրանցվել', analyticsAria: 'Վերլուծական տվյալների կարգավորումներ', analyticsQuestion: 'Թույլատրե՞լ անանուն վերլուծությունը։', analyticsNotice: 'Մենք օգտագործում ենք անանուն վիճակագրություն։',
      reject: 'Մերժել', acceptAnalytics: 'Թույլատրել', continue: 'Շարունակել', telegramFailure: 'Telegram-ով մուտքը չի ավարտվել', telegramCancelled: 'Telegram-ով մուտքը չեղարկվել կամ չի ավարտվել։ Փորձեք կրկին։',
      creatorOffer: 'Զեղչային առաջարկ ստեղծողների համար', pricingOffer: 'Hansora-ի գնային առաջարկ', closeOffer: 'Փակել առաջարկը', openingGoogle: 'Բացվում է Google-ով մուտքը…', googleFailed: 'Google-ով մուտքը ձախողվեց։',
      openingTelegram: 'Բացվում է Telegram-ով մուտքը…', tryAgain: 'Փորձեք կրկին։', enterCredentials: 'Մուտքագրեք էլփոստը և գաղտնաբառը։', signingIn: 'Մուտք է կատարվում…', loginFailed: 'Մուտքը ձախողվեց։', notLoggedIn: 'Մուտք չեք գործել', notEnoughCredits: 'Բավարար կրեդիտներ չկան', getCredits: 'Գնել կրեդիտ', getCreditsAria: 'Դուք ունեք 0 կրեդիտ։ Գնել կրեդիտ', outOfCreditsTitle: 'Ձեր կրեդիտները սպառվել են', outOfCreditsText: 'Համալրեք՝ շարունակելու համար։ Կրեդիտները ժամկետ չունեն։', starterCta: 'Ստանալ {credits} կրեդիտ {price}-ով', seePacks: 'Ընտրել կրեդիտների փաթեթ',
      emailPassword: 'Էլփոստ և գաղտնաբառ', orEmail: 'ԿԱՄ', backToOptions: 'Վերադառնալ տարբերակներին', repeatPassword: 'Կրկնել գաղտնաբառը', haveAccount: 'Արդեն ունե՞ք հաշիվ։ Մուտք գործել', needAccount: 'Նոր օգտատե՞ր եք։ Գրանցվել', createAccountButton: 'Ստեղծել հաշիվ', creatingAccount: 'Հաշիվը ստեղծվում է…', passwordsDoNotMatch: 'Գաղտնաբառերը չեն համընկնում։', passwordTooShort: 'Գաղտնաբառը պետք է պարունակի առնվազն 6 նիշ։', invalidEmail: 'Մուտքագրեք վավեր էլփոստի հասցե։', invalidCredentials: 'Էլփոստը կամ գաղտնաբառը սխալ է։', emailMayExist: 'Այս էլփոստով հնարավոր է արդեն հաշիվ կա։ Փորձեք մուտք գործել կամ օգտագործեք այլ էլփոստ։', verifyTitle: 'Ստուգեք ձեր փոստը', verificationSent: 'Մուտքագրեք այս հասցեին ուղարկված հաստատման կոդը՝', verificationCode: '6-նիշ կոդ', verifyCode: 'Հաստատել և շարունակել', verifyingCode: 'Կոդը ստուգվում է…', resendCode: 'Կրկին ուղարկել կոդը', codeResent: 'Նոր հաստատման կոդն ուղարկվեց։', signupFailed: 'Չհաջողվեց ստեղծել հաշիվը։', verificationFailed: 'Հաստատման կոդը սխալ է կամ ժամկետանց։', emailNotConfirmed: 'Մուտք գործելուց առաջ հաստատեք ձեր էլփոստը։',
      forgotPassword: 'Մոռացե՞լ եք գաղտնաբառը', recoveryEmailTitle: 'Վերականգնել գաղտնաբառը', recoveryEmailInstructions: 'Մուտքագրեք ձեր Hansora հաշվի էլփոստի հասցեն։', sendRecoveryEmail: 'Ուղարկել վերականգնման նամակ', sendingRecoveryEmail: 'Վերականգնման նամակն ուղարկվում է…', recoveryEmailSent: 'Եթե այս էլփոստով հաշիվ կա, վերականգնման հղումն ուղարկվել է։', recoveryFailed: 'Չհաջողվեց ուղարկել վերականգնման նամակը։ Փորձեք կրկին։', backToLogin: 'Վերադառնալ մուտքին', resetPasswordTitle: 'Ստեղծեք նոր գաղտնաբառ', recoveryInstructions: 'Մուտքագրեք և հաստատեք ձեր նոր գաղտնաբառը։', newPassword: 'Նոր գաղտնաբառ', repeatNewPassword: 'Կրկնել նոր գաղտնաբառը', updatePassword: 'Թարմացնել գաղտնաբառը', updatingPassword: 'Գաղտնաբառը թարմացվում է…', passwordUpdated: 'Ձեր գաղտնաբառը թարմացվել է։ Կարող եք շարունակել օգտվել Hansora-ից։', showPassword: 'Ցուցադրել գաղտնաբառը', hidePassword: 'Թաքցնել գաղտնաբառը'
    },
    ru: {
      home: 'Главная страница HANSORA AI', primaryNav: 'Основная навигация', image: 'Изображения', imageMenu: 'Инструменты и модели изображений', imageSection: 'Модели и инструменты изображений',
      video: 'Видео', videoMenu: 'Видеомодели', features: 'Инструменты', featureMenu: 'Дополнительные инструменты', imageTools: 'Инструменты для изображений', videoAudioTools: 'Инструменты для видео и аудио',
      audio: 'Аудио', audioTools: 'Аудиоинструменты', trend: 'Тренды', automation: 'Automation', chatgptPlugin: 'ChatGPT Plugin', chatgptPluginFull: 'Плагин ChatGPT', pricing: 'Цены', pricingAria: 'Цены со скидкой 30%', discount: 'СКИДКА 30%', login: 'Войти', openAccount: 'Открыть меню аккаунта',
      startCreating: 'Начать создавать', profile: 'Профиль', history: 'История', credits: 'Кредиты', aiCourse: 'AI-курс', logout: 'Выйти', language: 'Язык',
      closeCourse: 'Закрыть выбор языка курса', courseEyebrow: 'AI-курс Hansora', courseTitle: 'Выберите язык курса', courseIntro: 'Выберите язык, на котором хотите проходить обучение.',
      closeLanguage: 'Закрыть выбор языка', languageEyebrow: 'Язык Hansora', languageTitle: 'Выберите язык сайта', languageIntro: 'Выберите язык этой страницы, меню и всех окон Hansora.', current: 'Выбрано',
      logIn: 'Войти', createAccount: 'Создайте аккаунт', google: 'Продолжить с Google', telegram: 'Продолжить с Telegram', secureAuth: 'Безопасно продолжите через Google, Telegram или с помощью эл. почты и пароля.',
      or: 'или', email: 'Эл. почта', password: 'Пароль', signUp: 'Зарегистрироваться', analyticsAria: 'Настройки аналитики', analyticsQuestion: 'Разрешить анонимную аналитику?', analyticsNotice: 'Мы собираем анонимную статистику.',
      reject: 'Отклонить', acceptAnalytics: 'Разрешить', continue: 'Продолжить', telegramFailure: 'Вход через Telegram не завершён', telegramCancelled: 'Вход через Telegram отменён или не завершён. Попробуйте ещё раз.',
      creatorOffer: 'Скидочное предложение для создателей', pricingOffer: 'Ценовое предложение Hansora', closeOffer: 'Закрыть предложение', openingGoogle: 'Открывается вход через Google…', googleFailed: 'Не удалось войти через Google.',
      openingTelegram: 'Открывается вход через Telegram…', tryAgain: 'Попробуйте ещё раз.', enterCredentials: 'Введите эл. почту и пароль.', signingIn: 'Выполняется вход…', loginFailed: 'Не удалось войти.', notLoggedIn: 'Вход не выполнен', notEnoughCredits: 'Недостаточно кредитов', getCredits: 'Пополнить', getCreditsAria: 'У вас 0 кредитов. Пополнить', outOfCreditsTitle: 'Кредиты закончились', outOfCreditsText: 'Пополните баланс, чтобы продолжить. Кредиты не сгорают.', starterCta: 'Получить {credits} кредитов за {price}', seePacks: 'Выбрать пакет кредитов',
      emailPassword: 'Эл. почта и пароль', orEmail: 'ИЛИ', backToOptions: 'Назад к вариантам', repeatPassword: 'Повторите пароль', haveAccount: 'Уже есть аккаунт? Войти', needAccount: 'Нет аккаунта? Зарегистрироваться', createAccountButton: 'Создать аккаунт', creatingAccount: 'Создаём аккаунт…', passwordsDoNotMatch: 'Пароли не совпадают.', passwordTooShort: 'Пароль должен содержать не менее 6 символов.', invalidEmail: 'Введите действительный адрес электронной почты.', invalidCredentials: 'Неверный адрес электронной почты или пароль.', emailMayExist: 'Возможно, для этой почты уже есть аккаунт. Попробуйте войти или используйте другую почту.', verifyTitle: 'Проверьте почту', verificationSent: 'Введите код подтверждения, отправленный на', verificationCode: '6-значный код', verifyCode: 'Подтвердить и продолжить', verifyingCode: 'Проверяем код…', resendCode: 'Отправить код ещё раз', codeResent: 'Новый код подтверждения отправлен.', signupFailed: 'Не удалось создать аккаунт.', verificationFailed: 'Код подтверждения неверен или истёк.', emailNotConfirmed: 'Подтвердите эл. почту перед входом.',
      forgotPassword: 'Забыли пароль?', recoveryEmailTitle: 'Восстановление пароля', recoveryEmailInstructions: 'Введите адрес электронной почты вашего аккаунта Hansora.', sendRecoveryEmail: 'Отправить письмо для восстановления', sendingRecoveryEmail: 'Отправляем письмо…', recoveryEmailSent: 'Если для этой почты есть аккаунт, ссылка для восстановления отправлена.', recoveryFailed: 'Не удалось отправить письмо для восстановления. Попробуйте ещё раз.', backToLogin: 'Вернуться ко входу', resetPasswordTitle: 'Создайте новый пароль', recoveryInstructions: 'Введите и подтвердите новый пароль.', newPassword: 'Новый пароль', repeatNewPassword: 'Повторите новый пароль', updatePassword: 'Обновить пароль', updatingPassword: 'Обновляем пароль…', passwordUpdated: 'Ваш пароль обновлён. Можно продолжать пользоваться Hansora.', showPassword: 'Показать пароль', hidePassword: 'Скрыть пароль'
    }
  };

  const NOTE_TRANSLATIONS = {
    hy: { 'Video edit and motion control':'Տեսանյութի խմբագրում և շարժման կառավարում','Meta video with sound, from text, photos or videos':'Meta-ի տեսանյութ՝ ձայնով, տեքստից, լուսանկարներից կամ տեսանյութերից','Newest Kling, up to 45 s with sound':'Նորագույն Kling, մինչև 45 վ՝ ձայնով','Any sound from text':'Ցանկացած ձայն՝ տեքստից','Cheaper Seedance 2.5':'Ավելի մատչելի Seedance 2.5','Newest Seedance, up to 4K':'Seedance-ի նորագույն մոդելը՝ մինչև 4K','Faster, cheaper Seedance 2.6':'Ավելի արագ և մատչելի Seedance 2.6','1080p video with native audio':'1080p տեսանյութ՝ բնական ձայնով','Video up to 45 s with native audio':'Մինչև 45 վրկ տեսանյութ՝ բնական ձայնով','Newest Google images, up to 8K':'Google-ի նորագույն պատկերներ, մինչև 8K','Newest Seedream images':'Seedream-ի նորագույն պատկերներ','Fast low-cost images':'Արագ և մատչելի պատկերներ','Faster, cheaper Kling 4.0':'Ավելի արագ և մատչելի Kling 4.0','Transform video characters':'Փոխակերպել տեսանյութի կերպարները','Latest image generation':'Պատկերների նորագույն գեներացում','Fast image edits':'Պատկերների արագ խմբագրում','Low-cost 1K image edits':'Մատչելի 1K պատկերների խմբագրում','Pro image generation':'Պրոֆեսիոնալ պատկերների գեներացում','Pro controlled image edits':'Պրոֆեսիոնալ վերահսկվող խմբագրում','Light creative images':'Արագ ստեղծագործական պատկերներ','Stylized image model':'Ոճավորված պատկերների մոդել','Image generator':'Պատկերների գեներացում','Image and frame work':'Պատկերների և կադրերի ստեղծում','Image generation':'Պատկերների գեներացում','Creative image model':'Ստեղծագործական պատկերների մոդել','OpenAI image model':'OpenAI-ի պատկերների մոդել','Image editing':'Պատկերների խմբագրում','Increase image quality':'Բարձրացնել պատկերի որակը','Different angles chosen':'Ստեղծել տարբեր դիտանկյուններ','Extend image edges':'Ընդլայնել պատկերի եզրերը','Character creator':'Կերպարների ստեղծում','Product selling cards':'Վաճառող ապրանքային քարտեր','Cartoon prompt builder':'Մուլտֆիլմի prompt-ների ստեղծում','Cinematic video model':'Կինեմատոգրաֆիկ տեսանյութերի մոդել','Advanced video generation':'Տեսանյութերի առաջադեմ գեներացում','Fast cinematic video model':'Արագ կինեմատոգրաֆիկ տեսանյութերի մոդել','Fast text or image video model':'Տեքստից կամ պատկերից արագ տեսանյութ','Prompt, image, and video inputs':'Prompt, պատկեր և տեսանյութ որպես մուտքային տվյալներ','Edit uploaded video':'Խմբագրել ներբեռնված տեսանյութը','Change video background':'Փոխել տեսանյութի ֆոնը','Change video lighting':'Փոխել տեսանյութի լուսավորությունը','Video and audio model':'Տեսանյութի և ձայնի մոդել','Google video model':'Google-ի տեսանյութերի մոդել','Cinematic video':'Կինեմատոգրաֆիկ տեսանյութ','Video with sound':'Ձայնով տեսանյութ','Fast Kling video model':'Kling-ի արագ տեսանյութերի մոդել','First and last frame control':'Առաջին և վերջին կադրերի կառավարում','Motion transfer':'Շարժման փոխանցում','Video transformation':'Տեսանյութի ձևափոխում','Increase video quality':'Բարձրացնել տեսանյութի որակը','Talking avatar video':'Խոսող avatar տեսանյութ','Add your kid in cartoon':'Ավելացնել ձեր երեխային մուլտֆիլմում','Generate voice from text':'Տեքստից ձայն գեներացնել','Separate clean vocals':'Առանձնացնել մաքուր վոկալը','Transform a voice':'Փոխակերպել ձայնը','Create music tracks':'Ստեղծել երաժշտական թրեքեր','Analyse hooks and ideas':'Վերլուծել հուկերն ու գաղափարները' },
    ru: { 'Meta video with sound, from text, photos or videos':'Видео от Meta со звуком, из текста, фото или видео','Newest Kling, up to 45 s with sound':'Новейший Kling, до 45 с со звуком','Any sound from text':'Любой звук из текста','Cheaper Seedance 2.5':'Seedance 2.5 дешевле','Newest Seedance, up to 4K':'Новейший Seedance, до 4K','Faster, cheaper Seedance 2.6':'Seedance 2.6 быстрее и дешевле','1080p video with native audio':'Видео 1080p со встроенным звуком','Video up to 45 s with native audio':'Видео до 45 с со встроенным звуком','Newest Google images, up to 8K':'Новейшие изображения Google, до 8K','Newest Seedream images':'Новейшие изображения Seedream','Fast low-cost images':'Быстрые и недорогие изображения','Faster, cheaper Kling 4.0':'Kling 4.0 быстрее и дешевле','Transform video characters':'Преобразовать персонажей видео','Latest image generation':'Новейшая генерация изображений','Fast image edits':'Быстрое редактирование изображений','Low-cost 1K image edits':'Доступное редактирование изображений 1K','Pro image generation':'Профессиональная генерация изображений','Pro controlled image edits':'Профессиональное управляемое редактирование','Light creative images':'Быстрые креативные изображения','Stylized image model':'Модель для стилизованных изображений','Image generator':'Генерация изображений','Image and frame work':'Работа с изображениями и кадрами','Image generation':'Генерация изображений','Creative image model':'Креативная модель изображений','OpenAI image model':'Модель изображений OpenAI','Image editing':'Редактирование изображений','Increase image quality':'Повысить качество изображения','Different angles chosen':'Создать разные ракурсы','Extend image edges':'Расширить границы изображения','Character creator':'Создание персонажей','Product selling cards':'Продающие карточки товаров','Cartoon prompt builder':'Создание prompt для мультфильмов','Cinematic video model':'Модель кинематографичного видео','Advanced video generation':'Продвинутая генерация видео','Fast cinematic video model':'Быстрая модель кинематографичного видео','Fast text or image video model':'Быстрое видео из текста или изображения','Prompt, image, and video inputs':'Prompt, изображение и видео на входе','Edit uploaded video':'Редактировать загруженное видео','Change video background':'Изменить фон видео','Change video lighting':'Изменить освещение видео','Video and audio model':'Модель видео и аудио','Google video model':'Видеомодель Google','Cinematic video':'Кинематографичное видео','Video with sound':'Видео со звуком','Fast Kling video model':'Быстрая видеомодель Kling','First and last frame control':'Управление первым и последним кадрами','Motion transfer':'Перенос движения','Video transformation':'Преобразование видео','Increase video quality':'Повысить качество видео','Talking avatar video':'Видео с говорящим avatar','Add your kid in cartoon':'Добавить ребёнка в мультфильм','Generate voice from text':'Генерировать голос из текста','Separate clean vocals':'Отделить чистый вокал','Transform a voice':'Преобразовать голос','Create music tracks':'Создавать музыкальные треки','Analyse hooks and ideas':'Анализировать хуки и идеи' }
  };

  function copy(key) {
    return (HEADER_COPY[CURRENT_LANGUAGE] && HEADER_COPY[CURRENT_LANGUAGE][key]) || HEADER_COPY.en[key] || key;
  }

  function translatedNote(note) {
    return (NOTE_TRANSLATIONS[CURRENT_LANGUAGE] && NOTE_TRANSLATIONS[CURRENT_LANGUAGE][note]) || note;
  }

  function localizedHref(href, language) {
    const lang = LANGUAGE_SUFFIX[language] != null ? language : CURRENT_LANGUAGE;
    if (!href || href.charAt(0) === '#' || /^(?:mailto:|tel:|javascript:|data:)/i.test(href)) return href;
    try {
      const base = location.href || 'https://hansora.co/index.html';
      const url = new URL(href, base);
      if (url.origin !== location.origin) return href;
      let pathname = url.pathname || '/';
      if (pathname === '/') pathname = '/index.html';
      // Hansora Automation pages have _arm/_ru addresses too (netlify.toml serves the English file there).
      if (/^\/automation(?:-[a-z0-9-]+)?$/i.test(pathname)) pathname += '.html';
      if (/^\/henshin(?:-template)?(?:_(?:arm|ru))?\/?$/i.test(pathname)) pathname = pathname.replace(/\/$/,'')+'.html';
      if (/\/(?:course_arm|course_ru)\/?$/i.test(pathname) || !/\.html$/i.test(pathname)) {
        return location.protocol === 'file:' ? url.href : `${pathname}${url.search}${url.hash}`;
      }
      pathname = pathname.replace(/_(?:arm|ru)(?=\.html$)/i, '');
      pathname = pathname.replace(/\.html$/i, `${LANGUAGE_SUFFIX[lang]}.html`);
      url.pathname = pathname;
      return location.protocol === 'file:' ? url.href : `${url.pathname}${url.search}${url.hash}`;
    } catch (_) {
      return href;
    }
  }

  function profileLanguageValue(language) {
    if (language === 'hy') return 'arm';
    if (language === 'ru') return 'ru';
    return 'en';
  }

  function pageLanguageFromProfile(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'arm' || normalized === 'hy') return 'hy';
    if (normalized === 'ru') return 'ru';
    return 'en';
  }

  function isCourseLandingPath() {
    return /\/(?:course_arm|course_ru)(?:\.html)?\/?$/i.test(location.pathname || '');
  }

  function registrationLanguageChoiceIsRequired(user) {
    const target = user || currentUser;
    if (!target || !target.id) return false;
    try {
      return localStorage.getItem(REGISTRATION_LANGUAGE_CHOICE_KEY) === target.id;
    } catch (_) {
      return false;
    }
  }

  function storeRegistrationLanguageChoice(user) {
    if (!user || !user.id) return;
    try { localStorage.setItem(REGISTRATION_LANGUAGE_CHOICE_KEY, user.id); } catch (_) {}
  }

  function registrationLanguageChoiceIsCompleted(user) {
    const target = user || currentUser;
    if (!target || !target.id) return false;
    try {
      return localStorage.getItem(`${REGISTRATION_LANGUAGE_COMPLETED_PREFIX}${target.id}`) === '1';
    } catch (_) {
      return false;
    }
  }

  function completeRegistrationLanguageChoice(user) {
    const target = user || currentUser;
    if (!target || !target.id) return;
    try {
      localStorage.setItem(`${REGISTRATION_LANGUAGE_COMPLETED_PREFIX}${target.id}`, '1');
    } catch (_) {}
  }

  function clearRegistrationLanguageChoice(user) {
    const target = user || currentUser;
    try {
      const storedUserId = localStorage.getItem(REGISTRATION_LANGUAGE_CHOICE_KEY);
      if (!target || !target.id || storedUserId === target.id) {
        localStorage.removeItem(REGISTRATION_LANGUAGE_CHOICE_KEY);
      }
    } catch (_) {}
  }

  function announceRegistrationLanguageChoice(user) {
    if (!user || !user.id) return;
    storeRegistrationLanguageChoice(user);
    window.dispatchEvent(new CustomEvent(REGISTRATION_LANGUAGE_CHOICE_EVENT, {
      detail: { userId: user.id }
    }));
  }

  async function saveProfileLanguagePreference(language) {
    try { localStorage.setItem(LANGUAGE_STORAGE_KEY, language); } catch (_) {}
    if (!sb || !currentUser || !currentUser.id) return true;
    try {
      const { error } = await sb
        .from('profiles')
        .update({ language: profileLanguageValue(language) })
        .eq('user_id', currentUser.id);
      if (error) throw error;
      return true;
    } catch (error) {
      console.warn('Hansora profile language save failed', error);
      return false;
    }
  }

  async function synchronizeProfileLanguage(user) {
    if (!sb || !user || !user.id) return false;
    try {
      const { data, error } = await sb
        .from('profiles')
        .select('language')
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) throw error;

      const preferredLanguage = pageLanguageFromProfile(data && data.language);
      try { localStorage.setItem(LANGUAGE_STORAGE_KEY, preferredLanguage); } catch (_) {}
      if (isCourseLandingPath() || preferredLanguage === CURRENT_LANGUAGE) return false;

      const destination = localizedHref(location.href, preferredLanguage);
      const currentLocation = `${location.pathname}${location.search}${location.hash}`;
      if (!destination || destination === location.href || destination === currentLocation) return false;
      window.location.replace(destination);
      return true;
    } catch (error) {
      console.warn('Hansora profile language restore failed', error);
      return false;
    }
  }

  function siteHref(href, language) {
    return withAffiliateRef(localizedHref(href, language));
  }

  function normalizeMcpAuthReturn(value) {
    try {
      const target = new URL(String(value || ''), location.origin);
      if (target.origin !== location.origin) return '';
      if (!/^\/oauth\/consent(?:\.html)?\/?$/i.test(target.pathname)) return '';
      if (!target.searchParams.get('authorization_id')) return '';
      return `${target.pathname}${target.search}${target.hash}`;
    } catch (_) {
      return '';
    }
  }

  function captureMcpAuthReturn() {
    const returnTo = normalizeMcpAuthReturn(new URLSearchParams(location.search).get('mcp_return_to'));
    if (!returnTo) return '';
    try {
      sessionStorage.setItem(MCP_AUTH_RETURN_KEY, JSON.stringify({ returnTo: returnTo, createdAt: Date.now() }));
    } catch (_) {}
    return returnTo;
  }

  function getPendingMcpAuthReturn() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(MCP_AUTH_RETURN_KEY) || 'null');
      const returnTo = normalizeMcpAuthReturn(saved && saved.returnTo);
      const createdAt = Number(saved && saved.createdAt);
      if (!returnTo || !Number.isFinite(createdAt) || Date.now() - createdAt > MCP_AUTH_RETURN_MAX_AGE_MS) {
        sessionStorage.removeItem(MCP_AUTH_RETURN_KEY);
        return '';
      }
      return returnTo;
    } catch (_) {
      try { sessionStorage.removeItem(MCP_AUTH_RETURN_KEY); } catch (_) {}
      return '';
    }
  }

  function clearPendingMcpAuthReturn() {
    try { sessionStorage.removeItem(MCP_AUTH_RETURN_KEY); } catch (_) {}
  }

  // Hansora Automation pages remember where the visitor was before logging in; Google/Telegram
  // logins come back to /index.html, so we send them back to that Automation page from here.
  const AUTOMATION_AUTH_RETURN_KEY = 'hansora.automation.auth_return.v1';
  // Kept for 2 hours: creating a Google account or waiting for an email code can take longer than a few minutes.
  const AUTOMATION_RETURN_MS = 2 * 60 * 60 * 1000;
  function takeAutomationAuthReturn() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(AUTOMATION_AUTH_RETURN_KEY) || 'null'); } catch (_) {}
    if (!saved) return '';
    const path = String(saved.path || '');
    const fresh = Date.now() - Number(saved.createdAt || 0) < AUTOMATION_RETURN_MS;
    const valid = /^\/automation(?:-[a-z]+)?(?:\.html)?(?:[?#][^\s]*)?$/.test(path);
    const here = location.pathname + location.search + location.hash;
    if (!fresh || !valid || path === here || path.split(/[?#]/)[0] === location.pathname) {
      try { localStorage.removeItem(AUTOMATION_AUTH_RETURN_KEY); } catch (_) {}
      return '';
    }
    try { localStorage.removeItem(AUTOMATION_AUTH_RETURN_KEY); } catch (_) {}
    return path;
  }

  function peekAutomationAuthReturn() {
    if (!document.body || !document.body.dataset.automationPage) return '';
    try {
      const saved = JSON.parse(localStorage.getItem(AUTOMATION_AUTH_RETURN_KEY) || 'null');
      const path = String(saved && saved.path || '');
      if (Date.now() - Number(saved && saved.createdAt || 0) >= AUTOMATION_RETURN_MS) return '';
      return /^\/automation(?:-[a-z]+)?(?:\.html)?(?:[?#][^\s]*)?$/.test(path) ? path : '';
    } catch (_) { return ''; }
  }

  // Logging in from a pricing page (the header's Login, not only Buy) comes back to that pricing page, not the home
  // page. A Buy click saves its own entry first (with the package to buy); that one is kept.
  function rememberPricingAuthReturn() {
    if (!/^\/pricing(?:_ru|_arm)?(?:\.html)?$/.test(location.pathname)) return;
    try {
      const saved = JSON.parse(localStorage.getItem('hansora:pricing-buy-return') || 'null');
      if (saved && Date.now() - Number(saved.createdAt || 0) < 15 * 60 * 1000) return;
      localStorage.setItem('hansora:pricing-buy-return', JSON.stringify({ path: `${location.pathname}${location.search}`, createdAt: Date.now() }));
    } catch (_) {}
  }

  // A page to come back to after logging in, saved for 15 minutes: the pricing page (Buy clicked while logged out,
  // saved by pricing*.html) or the history page (opened logged out from ChatGPT, saved by usage*.html).
  function pendingPageReturn() {
    const pages = [
      ['hansora:pricing-buy-return', /^\/pricing(?:_ru|_arm)?(?:\.html)?(?:\?[^\s#]*)?$/],
      ['hansora:auth-return', /^\/usage(?:_ru|_arm)?(?:\.html)?(?:\?[^\s#]*)?$/]
    ];
    for (const [key, valid] of pages) {
      try {
        const saved = JSON.parse(localStorage.getItem(key) || 'null');
        const path = String(saved && saved.path || '');
        if (Date.now() - Number(saved && saved.createdAt || 0) < 15 * 60 * 1000 && valid.test(path)) return path;
      } catch (_) {}
    }
    return '';
  }

  function oauthReturnUrl() {
    // Logins started on an Automation page come straight back to Automation (index.html covers itself if Supabase
    // sends the visitor to the home page instead).
    const automationReturn = peekAutomationAuthReturn();
    if (automationReturn) return new URL(automationReturn.split('#')[0], location.origin).href;
    const mcpReturn = getPendingMcpAuthReturn();
    if (mcpReturn) {
      const callback = new URL('/index.html', location.origin);
      callback.searchParams.set('mcp_return_to', mcpReturn);
      return callback.href;
    }
    // Buy clicked while logged out on a pricing page, or the history page opened logged out: come back there.
    const pageReturn = pendingPageReturn();
    if (pageReturn) return new URL(pageReturn, location.origin).href;
    const target = localizedHref('/index.html');
    try { return new URL(target, location.origin).href; } catch (_) { return `${location.origin}${target}`; }
  }

  let sb = null;
  let currentUser = null;
  let currentCredits = 0;
  let authUiRevision = 0;
  let signupOfferTimer = null;
  let currentSubscription = null;
  let subscriptionLoadedAt = 0;
  let subscriptionUserId = null;
  let subscriptionPromise = null;
  let authCallbackArrivalWrite = Promise.resolve(false);
  const profileResolutionPromises = new Map();
  const authenticatedUserHandlingPromises = new Map();
  const registrationCompletionPromises = new Map();

  const IMAGE_MENU_MODELS = [
    { label: 'Nano Banana 3', id: 'nano-banana-3', icon: 'N3', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/13.png', note: 'Newest Google images, up to 8K', badge: 'NEW' },
    { label: 'Nano Banana 2.1', id: 'nano-banana-2-1', icon: 'N2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/13.png', note: 'Fast image edits' },
    { label: 'GPT Image 2.6', id: 'gpt-image-2-6', icon: 'G2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/2.png', note: 'Latest image generation' },
    { label: 'Seedream 5.5', id: 'seedream-5-5', icon: 'S5', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Newest Seedream images', badge: 'NEW' },
    { label: 'GPT Image 2.5', id: 'gpt-image-2-5', icon: 'G2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/2.png', note: 'OpenAI image model' },
    { label: 'GPT Image 2', id: 'gpt-image-2', icon: 'G2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/2.png', note: 'Latest image generation' },
    { label: 'Nano Banana 2', id: 'nano-banana-2', icon: 'N2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/13.png', note: 'Fast image edits' },
    { label: 'Nano Banana 2 Lite', id: 'nano-banana-2-lite', icon: 'NL', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/13.png', note: 'Low-cost 1K image edits' },
    { label: 'Nano Banana Pro', id: 'nano-banana-pro', icon: 'NP', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/13.png', note: 'Pro image generation' },
    { label: 'Seedream 5.0 Pro', id: 'seedream-5-pro', icon: 'SP', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Pro controlled image edits' },
    { label: 'Seedream 5 Flash', id: 'seedream-5-flash', icon: 'S', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Light creative images' },
    { label: 'Seedream 5.0 Lite', id: 'seedream-5-lite', icon: 'S', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Light creative images' },
    { label: 'FLUX 3 Klein', id: 'flux-3-klein', icon: 'FX', logoUrl: '/icons/flux.svg', note: 'Fast low-cost images' },
    { label: 'Grok Image', id: 'grok-image', icon: 'X', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/4.png', note: 'Stylized image model' },
    { label: 'Seedream 4.5', id: 'seedream-4-5', icon: 'S4', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Image generator' },
    { label: 'Wan 2.7', id: 'wan-2-7', icon: 'W', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/6.png', note: 'Image and frame work' },
    { label: 'Qwen 2', id: 'qwen-2', icon: 'Q2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/6.png', note: 'Image generation' },
    { label: 'Z Image', id: 'z-image', icon: 'Z', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/6.png', note: 'Creative image model' },
    { label: 'GPT Image 1.5', id: 'gpt-image-1-5', icon: 'G1', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/2.png', note: 'OpenAI image model' },
    { label: 'Nano Banana', id: 'nano-banana', icon: 'NB', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/13.png', note: 'Image editing' },
  ];

  const IMAGE_MENU_TOOLS = [
    { label: 'Image Upscale', href: '/upscale.html?mode=image', icon: 'UP', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/7.png', note: 'Increase image quality' },
    { label: 'Full angles', href: '/expand.html?mode=angles', icon: 'FA', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/8.png', note: 'Different angles chosen' },
    { label: 'Expand', href: '/expand.html?mode=expand', icon: 'EX', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/9.png', note: 'Extend image edges' },
    { label: 'Character', href: '/character.html', icon: 'CH', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/11.png', note: 'Character creator' },
    { label: 'Product Card', href: '/product_card.html', icon: 'PC', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/12.png', note: 'Product selling cards' },
  ];

  const PROMPT_BUILDER_TOOL = {
    label: 'Prompt Builder',
    href: '/prompt-builder.html',
    icon: 'PB',
    logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/17.png',
    note: 'Cartoon prompt builder'
  };

  const VIDEO_MENU_ITEMS = [
    { label: 'Henshin', href: '/henshin.html', logoUrl: '/icons/henshin.svg', note: 'Video edit and motion control' },
    { label: 'Seedance 2.5', id: 'seedance25', icon: 'S2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Cinematic video model' },
    { label: 'HappyWan', id: 'happywan', icon: 'HW', logoUrl: '/icons/happywan.svg', note: 'Video up to 45 s with native audio', badge: 'NEW' },
    { label: 'Seedance 2.6', id: 'seedance26', icon: 'S26', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Newest Seedance, up to 4K', badge: 'NEW' },
    { label: 'Seedance 2.6 Flash', id: 'seedance26-flash', icon: 'S26', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Faster, cheaper Seedance 2.6', badge: 'NEW' },
    { label: 'Seedance 2.5 Flash', id: 'seedance25-flash', icon: 'S2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Cheaper Seedance 2.5' },
    { label: 'MAGI-2', id: 'magi-2', icon: 'M2', logoUrl: '/icons/magi.svg', note: '1080p video with native audio', badge: 'NEW' },
    { label: 'Kling 4.5', id: 'kling45', icon: 'K45', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/14.png', note: 'Newest Kling, up to 45 s with sound' },
    { label: 'Muse Video 2', id: 'muse-video-2', icon: 'MV2', logoUrl: '/icons/muse.svg', note: 'Meta video with sound, from text, photos or videos' },
    { label: 'Kling 4.0 Flash', id: 'kling40-flash', icon: 'K4', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/14.png', note: 'Faster, cheaper Kling 4.0' },
    { label: 'Kling 4.0', id: 'kling40', icon: 'K4', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/14.png', note: 'Image, video and voice references' },
    { label: 'Gemini Omni Flash 1.2', id: 'gemini-omni-flash-1-2', icon: 'GO', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/3.png', note: 'Newest Gemini video, up to 15 s' },
    { label: 'Gemini Omni Flash 1.1', id: 'gemini-omni-flash-1-1', icon: 'GO', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/3.png', note: 'Prompt, image, and video inputs' },
    { label: 'Wan 3.0', id: 'wan-3', icon: 'W3', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/6.png', note: 'Advanced video generation' },
    { label: 'Seedance 2.0', id: 'seedance-2', icon: 'S2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Cinematic video model' },
    { label: 'Kling 3.0', id: 'kling-3', icon: 'K3', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/14.png', note: 'Advanced video generation' },
    { label: 'Seedance 2.0 Mini', id: 'seedance-2-mini', icon: 'SM', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/5.png', note: 'Fast cinematic video model' },
    { label: 'Kling 3 Turbo', id: 'kling-3-turbo', icon: 'KT', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/14.png', note: 'Fast text or image video model' },
    { label: 'Video Edit', href: '/henshin.html?mode=edit', icon: 'VE', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/22.png', note: 'Edit uploaded video' },
    { label: 'Background Change', href: '/background-change.html', icon: 'BG', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/23.png', note: 'Change video background' },
    { label: 'Video Relight', href: '/video-relight.html', icon: 'VR', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/24.png', note: 'Change video lighting' },
    { label: 'HappyHorse 1.0', id: 'happyhorse-1', icon: 'HH', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/15.png', note: 'Video and audio model' },
    { label: 'Veo 3.1', id: 'veo31', icon: 'V3', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/3.png', note: 'Google video model' },
    { label: 'Grok', id: 'grok-video', icon: 'GX', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/4.png', note: 'Cinematic video' },
    { label: 'Kling 2.6', id: 'kling26', icon: 'K2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/14.png', note: 'Video with sound' },
    { label: 'Kling 2.5 Turbo', id: 'kling-2-5-turbo', icon: 'KT', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/14.png', note: 'Fast Kling video model' },
    { label: 'Wan 2.7', id: 'wan-2-7-video', icon: 'W', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/6.png', note: 'First and last frame control' },
    { label: 'Kling Motion Control', id: 'kling-motion-control', icon: 'KM', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/14.png', note: 'Motion transfer' },
    { label: 'Aleph', id: 'aleph', icon: 'A', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/16.png', note: 'Video transformation' },
    { label: 'Video upscale', href: '/upscale.html?mode=video', icon: 'VU', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/25.png', note: 'Increase video quality' },
    { label: 'Lips sync / Avatar', href: '/lipsync.html', icon: 'LS', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/26.png', note: 'Talking avatar video' },
    { label: 'Kid Cartoon', href: '/kid-cartoon.html', icon: 'KC', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/27.png', note: 'Add your kid in cartoon' },
  ];

  const AUDIO_MENU_ITEMS = [
    { label: 'Text to speech', href: '/audio.html?tool=text-to-speech', icon: 'T2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/18.png', note: 'Generate voice from text' },
    { label: 'Voice isolater', href: '/audio.html?tool=voice-isolater', icon: 'VI', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/19.png', note: 'Separate clean vocals' },
    { label: 'Song Creation', href: '/audio.html?tool=song-creation', icon: 'SC', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/20.png', note: 'Create music tracks' },
    { label: 'Sound effects', href: '/audio.html?tool=sound-effects', icon: 'SE', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/18.png', note: 'Any sound from text' },
  ];

  const CAPTION_STUDIO_COPY = {
    en: { label: 'Caption & Montage', note: 'Add captions and edit videos' },
    ru: { label: 'Субтитры и монтаж', note: 'Добавляйте субтитры и монтируйте видео' },
    hy: { label: 'Ենթագրեր և մոնտաժ', note: 'Ավելացրեք ենթագրեր և մոնտաժեք տեսանյութեր' }
  };
  const CAPTION_STUDIO_TOOL = {
    ...CAPTION_STUDIO_COPY[CURRENT_LANGUAGE],
    href: '/caption-studio.html',
    logoUrl: '/icons/caption-studio.svg'
  };

  const MOTION_STUDIO_COPY = {
    en: { label: 'Motion Studio', note: 'AI adds animations to your video' },
    ru: { label: 'Motion Studio', note: 'ИИ добавит анимации в ваше видео' },
    hy: { label: 'Motion Studio', note: 'AI-ը կավելացնի անիմացիաներ տեսանյութին' }
  };
  const MOTION_STUDIO_TOOL = {
    ...MOTION_STUDIO_COPY[CURRENT_LANGUAGE],
    href: '/motion-studio.html',
    logoUrl: '/icons/motion-studio.svg',
    badge: 'NEW'
  };

  const FEATURE_MENU_ITEMS = [
    { label: 'Henshin', href: '/henshin.html', logoUrl: '/icons/henshin.svg', note: 'Video edit and motion control' },
    MOTION_STUDIO_TOOL,
    CAPTION_STUDIO_TOOL,
    { label: 'Video upscale', href: '/upscale.html?mode=video', icon: 'VU', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/25.png', note: 'Increase video quality' },
    { label: 'Video Edit', href: '/henshin.html?mode=edit', icon: 'VE', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/22.png', note: 'Edit uploaded video' },
    { label: 'Background Change', href: '/background-change.html', icon: 'BG', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/23.png', note: 'Change video background' },
    { label: 'Video Relight', href: '/video-relight.html', icon: 'VR', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/24.png', note: 'Change video lighting' },
    { label: 'Lipsync Avatar', href: '/lipsync.html', icon: 'LA', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/26.png', note: 'Talking avatar video' },
    { label: 'Text to speech', href: '/audio.html?tool=text-to-speech', icon: 'T2', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/18.png', note: 'Generate voice from text' },
    { label: 'Voice isolater', href: '/audio.html?tool=voice-isolater', icon: 'VI', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/19.png', note: 'Separate clean vocals' },
    { label: 'Song Creation', href: '/audio.html?tool=song-creation', icon: 'SC', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/20.png', note: 'Create music tracks' },
    { label: 'Sound effects', href: '/audio.html?tool=sound-effects', icon: 'SE', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/18.png', note: 'Any sound from text' },
    { label: 'Hook analyse', href: '/analyse.html', icon: 'HA', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/21.png', note: 'Analyse hooks and ideas' },
    { label: 'Kid Cartoon', href: '/kid-cartoon.html', icon: 'KC', logoUrl: 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/website%20content/LOGOS/27.png', note: 'Add your kid in cartoon' },
  ];

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  function normalizeAiCoursePath(pathname) {
    const path = String(pathname || '').replace(/\/+$/, '') || '/';
    if (path === '/course_arm' || path === '/course_arm.html') return '/course_arm';
    if (path === '/course_ru' || path === '/course_ru.html') return '/course_ru';
    return '';
  }

  function rememberCourseAuthReturn(pathname) {
    const coursePath = normalizeAiCoursePath(pathname);
    if (!coursePath) return '';
    try {
      localStorage.setItem(COURSE_AUTH_RETURN_KEY, JSON.stringify({
        path: coursePath,
        createdAt: Date.now()
      }));
    } catch (_) {}
    return coursePath;
  }

  function getPendingCourseAuthReturn() {
    try {
      const saved = JSON.parse(localStorage.getItem(COURSE_AUTH_RETURN_KEY) || 'null');
      const path = normalizeAiCoursePath(saved && saved.path);
      const createdAt = Number(saved && saved.createdAt);
      if (!path || !Number.isFinite(createdAt) || Date.now() - createdAt > COURSE_AUTH_RETURN_MAX_AGE_MS) {
        localStorage.removeItem(COURSE_AUTH_RETURN_KEY);
        return '';
      }
      return path;
    } catch (_) {
      try { localStorage.removeItem(COURSE_AUTH_RETURN_KEY); } catch (_) {}
      return '';
    }
  }

  function clearPendingCourseAuthReturn() {
    try { localStorage.removeItem(COURSE_AUTH_RETURN_KEY); } catch (_) {}
  }

  function rememberAiCourseOrigin(pathname) {
    const coursePath = normalizeAiCoursePath(pathname);
    if (!coursePath) return '';
    try {
      localStorage.setItem(AI_COURSE_ORIGIN_KEY, coursePath);
    } catch (_) {}
    return coursePath;
  }

  function captureAiCourseOrigin() {
    if (aiCourseOriginCaptureDone) return '';
    aiCourseOriginCaptureDone = true;
    const coursePath = normalizeAiCoursePath(location.pathname);
    if (!coursePath) return '';
    try {
      const existingPath = normalizeAiCoursePath(localStorage.getItem(AI_COURSE_PENDING_ORIGIN_KEY));
      const skippedPath = normalizeAiCoursePath(sessionStorage.getItem(AI_COURSE_SKIP_CAPTURE_KEY));
      sessionStorage.removeItem(AI_COURSE_SKIP_CAPTURE_KEY);
      if (skippedPath === coursePath) return '';
      // Only treat the course as an acquisition source when it is the entry
      // page. Clicking to it from another Hansora page remains an index visit.
      if (document.referrer) {
        const referrer = new URL(document.referrer);
        if (referrer.origin === location.origin) return existingPath;
      }
      // A newly opened external course link is a new acquisition entry and
      // must replace any unfinished/stale course source in this browser.
      localStorage.setItem(AI_COURSE_PENDING_ORIGIN_KEY, coursePath);
    } catch (_) {}
    return coursePath;
  }

  function promoteAiCourseOriginForAuthenticatedUser() {
    try {
      const pendingPath = normalizeAiCoursePath(localStorage.getItem(AI_COURSE_PENDING_ORIGIN_KEY));
      if (!pendingPath) return '';
      rememberAiCourseOrigin(pendingPath);
      localStorage.removeItem(AI_COURSE_PENDING_ORIGIN_KEY);
      return pendingPath;
    } catch (_) {
      return '';
    }
  }

  function getRememberedAiCourseOrigin() {
    try {
      return normalizeAiCoursePath(localStorage.getItem(AI_COURSE_ORIGIN_KEY));
    } catch (_) {
      return '';
    }
  }

  function getPendingAiCourseOrigin() {
    try {
      return normalizeAiCoursePath(localStorage.getItem(AI_COURSE_PENDING_ORIGIN_KEY));
    } catch (_) {
      return '';
    }
  }

  function signupSourceFromCoursePath(coursePath) {
    if (coursePath === '/course_arm') return 'course_arm';
    if (coursePath === '/course_ru') return 'course_ru';
    return 'index';
  }

  function cleanCampaignValue(value, maxLength) {
    const cleaned = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    return cleaned ? cleaned.slice(0, maxLength || 500) : null;
  }

  function currentLandingPage() {
    try {
      return `${location.origin}${location.pathname || '/'}${location.search || ''}`.slice(0, 2000);
    } catch (_) {
      return `${location.pathname || '/'}${location.search || ''}`.slice(0, 2000);
    }
  }

  function normalizeCampaignAttribution(value) {
    if (!value || !Number.isFinite(Number(value.capturedAt))) return null;
    if (Date.now() - Number(value.capturedAt) > CAMPAIGN_ATTRIBUTION_MAX_AGE_MS) return null;
    return {
      utmSource: cleanCampaignValue(value.utmSource, 500),
      utmMedium: cleanCampaignValue(value.utmMedium, 500),
      utmCampaign: cleanCampaignValue(value.utmCampaign, 500),
      utmContent: cleanCampaignValue(value.utmContent, 500),
      utmTerm: cleanCampaignValue(value.utmTerm, 500),
      landingPage: cleanCampaignValue(value.landingPage, 2000),
      capturedAt: Number(value.capturedAt)
    };
  }

  function readCampaignAttribution() {
    try {
      const value = normalizeCampaignAttribution(
        JSON.parse(localStorage.getItem(CAMPAIGN_ATTRIBUTION_KEY) || 'null')
      );
      if (!value) localStorage.removeItem(CAMPAIGN_ATTRIBUTION_KEY);
      return value;
    } catch (_) {
      return null;
    }
  }

  function captureCampaignAttribution() {
    try {
      const params = new URLSearchParams(location.search || '');
      const names = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
      const hasCampaign = names.some(function (name) {
        return cleanCampaignValue(params.get(name), 500) !== null;
      });
      // Short creative links: ?r1 (Reel 1), ?c1 (Creative 1), etc.
      // Only recognize r/c + digits so unrelated query flags are not campaigns.
      let creativeCode = null;
      for (const [name, value] of params.entries()) {
        if (value === '' && /^[rc]\d{1,10}$/i.test(name)) {
          creativeCode = name.toLowerCase();
          break;
        }
      }
      if (!hasCampaign && !creativeCode) return readCampaignAttribution();
      const attribution = {
        utmSource: cleanCampaignValue(params.get('utm_source'), 500),
        utmMedium: cleanCampaignValue(params.get('utm_medium'), 500),
        utmCampaign: cleanCampaignValue(params.get('utm_campaign'), 500),
        utmContent: cleanCampaignValue(params.get('utm_content'), 500) || creativeCode,
        utmTerm: cleanCampaignValue(params.get('utm_term'), 500),
        landingPage: currentLandingPage(),
        capturedAt: Date.now()
      };
      localStorage.setItem(CAMPAIGN_ATTRIBUTION_KEY, JSON.stringify(attribution));
      return attribution;
    } catch (_) {
      return readCampaignAttribution();
    }
  }

  function rememberSignupAttributionStart() {
    const coursePath = getPendingAiCourseOrigin();
    const source = signupSourceFromCoursePath(coursePath);
    const visitorId = readExistingAnalyticsVisitorId() || analyticsVisitorId();
    const sessionId = readExistingAnalyticsSessionId() || (visitorId ? analyticsSessionId() : null);
    const campaign = captureCampaignAttribution();
    const attribution = {
      source: source,
      landingPath: coursePath || '/index.html',
      visitorId: visitorId,
      sessionId: sessionId,
      utmSource: campaign ? campaign.utmSource : null,
      utmMedium: campaign ? campaign.utmMedium : null,
      utmCampaign: campaign ? campaign.utmCampaign : null,
      utmContent: campaign ? campaign.utmContent : null,
      utmTerm: campaign ? campaign.utmTerm : null,
      landingPage: campaign && campaign.landingPage ? campaign.landingPage : currentLandingPage(),
      startedAt: Date.now()
    };
    try {
      localStorage.setItem(SIGNUP_ATTRIBUTION_PENDING_KEY, JSON.stringify(attribution));
    } catch (_) {}
    return attribution;
  }

  function readSignupAttributionStart() {
    try {
      const value = JSON.parse(localStorage.getItem(SIGNUP_ATTRIBUTION_PENDING_KEY) || 'null');
      if (!value || !Number.isFinite(Number(value.startedAt))) return null;
      if (Date.now() - Number(value.startedAt) > SIGNUP_ATTRIBUTION_MAX_AGE_MS) {
        localStorage.removeItem(SIGNUP_ATTRIBUTION_PENDING_KEY);
        return null;
      }
      const source = value.source === 'course_arm' || value.source === 'course_ru'
        ? value.source
        : 'index';
      return {
        source: source,
        landingPath: source === 'course_arm'
          ? '/course_arm'
          : source === 'course_ru' ? '/course_ru' : '/index.html',
        visitorId: validAnalyticsId(value.visitorId),
        sessionId: validAnalyticsId(value.sessionId),
        utmSource: cleanCampaignValue(value.utmSource, 500),
        utmMedium: cleanCampaignValue(value.utmMedium, 500),
        utmCampaign: cleanCampaignValue(value.utmCampaign, 500),
        utmContent: cleanCampaignValue(value.utmContent, 500),
        utmTerm: cleanCampaignValue(value.utmTerm, 500),
        landingPage: cleanCampaignValue(value.landingPage, 2000),
        startedAt: Number(value.startedAt)
      };
    } catch (_) {
      return null;
    }
  }

  function isRecentlyCreatedAccount(user) {
    const createdAt = Date.parse(user && user.created_at ? user.created_at : '');
    return Number.isFinite(createdAt) && Date.now() - createdAt <= SIGNUP_ATTRIBUTION_MAX_AGE_MS;
  }

  async function countryCodeForSignupAttribution() {
    try {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(function () { controller.abort(); }, 1400) : null;
      const response = await fetch('/.netlify/functions/analytics-region', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Accept': 'application/json' },
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (!response.ok) return 'UNKNOWN';
      const result = await response.json();
      const country = String(result && result.country ? result.country : '').toUpperCase();
      return /^[A-Z]{2}$/.test(country) ? country : 'UNKNOWN';
    } catch (_) {
      return 'UNKNOWN';
    }
  }

  async function recordSignupAttribution(user) {
    const attribution = readSignupAttributionStart();
    if (!attribution || !user || !user.id || !sb) return false;
    if (!isRecentlyCreatedAccount(user)) {
      try { localStorage.removeItem(SIGNUP_ATTRIBUTION_PENDING_KEY); } catch (_) {}
      return false;
    }
    const countryCode = await countryCodeForSignupAttribution();
    const { error } = await sb.rpc('record_registration_attribution', {
      p_signup_source: attribution.source,
      p_country_code: countryCode,
      p_visitor_id: attribution.visitorId,
      p_session_id: attribution.sessionId,
      p_utm_source: attribution.utmSource,
      p_utm_medium: attribution.utmMedium,
      p_utm_campaign: attribution.utmCampaign,
      p_utm_content: attribution.utmContent,
      p_utm_term: attribution.utmTerm,
      p_landing_page: attribution.landingPage
    });
    if (error) {
      console.warn('Hansora signup attribution write failed', error);
      return false;
    }
    try { localStorage.removeItem(SIGNUP_ATTRIBUTION_PENDING_KEY); } catch (_) {}
    return true;
  }

  function isTelegramWebView() {
    const tg = window.Telegram && window.Telegram.WebApp;
    const ua = navigator.userAgent || '';
    const search = `${window.location.search || ''}${window.location.hash || ''}`;
    return !!tg || /\bTelegram\b/i.test(ua) || /tgWebApp/i.test(search);
  }

  function isSocialAuthWebView() {
    const ua = navigator.userAgent || '';
    return /Instagram|FBAN|FBAV|FB_IAB|Threads/i.test(ua);
  }

  function applyTelegramViewportFix() {
    if (!isTelegramWebView()) return;

    const root = document.documentElement;
    const body = document.body;
    const tg = window.Telegram && window.Telegram.WebApp;

    root.classList.add('hansora-telegram-webview');
    if (body) body.classList.add('hansora-telegram-webview');

    function updateViewportVars() {
      const viewportHeight = tg && Number(tg.viewportHeight) ? Number(tg.viewportHeight) : window.innerHeight;
      const stableViewportHeight = tg && Number(tg.stableViewportHeight) ? Number(tg.stableViewportHeight) : viewportHeight;
      root.style.setProperty('--hansora-tg-vh', `${Math.max(viewportHeight, stableViewportHeight)}px`);
      root.style.setProperty('--hansora-tg-safe-top', '0px');
      root.style.setProperty('--hansora-tg-safe-bottom', '0px');
    }

    try {
      if (tg) {
        tg.ready();
        if (typeof tg.expand === 'function') tg.expand();
        if (typeof tg.disableVerticalSwipes === 'function') tg.disableVerticalSwipes();
        if (typeof tg.onEvent === 'function') tg.onEvent('viewportChanged', updateViewportVars);
      }
    } catch (_) {}

    updateViewportVars();
    window.addEventListener('resize', updateViewportVars, { passive: true });
    window.addEventListener('orientationchange', updateViewportVars, { passive: true });
  }

  function ensureSupabaseClient() {
    if (window.__HANSORA_SB__) {
      sb = window.__HANSORA_SB__;
      return sb;
    }
    if (!window.supabase || !window.supabase.createClient) {
      console.error('Supabase library not loaded; cannot initialize Hansora header.');
      return null;
    }
    window.__HANSORA_SB__ = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    sb = window.__HANSORA_SB__;
    window.hansoraSupabase = sb;
    return sb;
  }

  function readCache(key, fallback = '') {
    try {
      const value = localStorage.getItem(CACHE_PREFIX + key);
      return value == null ? fallback : value;
    } catch (_) {
      return fallback;
    }
  }

  function writeCache(key, value) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, String(value));
    } catch (_) {}
  }

  function clearCache() {
    try {
      ['loggedIn', 'credits', 'avatar'].forEach((key) => localStorage.removeItem(CACHE_PREFIX + key));
    } catch (_) {}
  }

  const ANALYTICS_CONSENT_KEY = 'hansora.analytics.consent.v1';
  const ANALYTICS_CONSENT_VERSION = 'analytics-v1';
  const ANALYTICS_VISITOR_ID_KEY = 'hansora.analytics.visitor_id';
  const ANALYTICS_SESSION_ID_KEY = 'hansora.analytics.session_id';
  let analyticsConsentMemory = '';
  let analyticsConsentMode = 'pending';
  let analyticsAuthCache = null;

  function readAnalyticsConsent() {
    try {
      const saved = localStorage.getItem(ANALYTICS_CONSENT_KEY) || '';
      if (saved === 'accepted' || saved === 'rejected') return saved;
    } catch (_) {}
    return analyticsConsentMemory;
  }

  function writeAnalyticsConsent(value) {
    analyticsConsentMemory = value === 'accepted' ? 'accepted' : 'rejected';
    try {
      localStorage.setItem(ANALYTICS_CONSENT_KEY, analyticsConsentMemory);
      if (analyticsConsentMemory === 'rejected') {
        localStorage.removeItem(ANALYTICS_VISITOR_ID_KEY);
      }
    } catch (_) {}
  }

  function anonymousAnalyticsAllowed() {
    const consent = readAnalyticsConsent();
    if (consent === 'rejected') return false;
    if (analyticsConsentMode === 'consent_required') return consent === 'accepted';
    if (analyticsConsentMode === 'opt_out') return true;
    return false;
  }

  function analyticsVisitorId() {
    if (!anonymousAnalyticsAllowed()) return null;
    try {
      let value = localStorage.getItem(ANALYTICS_VISITOR_ID_KEY);
      if (!value) {
        value = window.crypto && typeof window.crypto.randomUUID === 'function'
          ? window.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
        localStorage.setItem(ANALYTICS_VISITOR_ID_KEY, value);
      }
      return value;
    } catch (_) {
      return null;
    }
  }

  function validAnalyticsId(value) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    return normalized.length >= 8 && normalized.length <= 128 ? normalized : null;
  }

  function readExistingAnalyticsVisitorId() {
    try {
      return validAnalyticsId(localStorage.getItem(ANALYTICS_VISITOR_ID_KEY));
    } catch (_) {
      return null;
    }
  }

  function readExistingAnalyticsSessionId() {
    try {
      return validAnalyticsId(sessionStorage.getItem(ANALYTICS_SESSION_ID_KEY));
    } catch (_) {
      return null;
    }
  }

  function restoreExistingAnalyticsSessionId(sessionId) {
    const existingSessionId = readExistingAnalyticsSessionId();
    const preservedSessionId = validAnalyticsId(sessionId);
    if (existingSessionId || !preservedSessionId) return existingSessionId;
    try {
      sessionStorage.setItem(ANALYTICS_SESSION_ID_KEY, preservedSessionId);
      return preservedSessionId;
    } catch (_) {
      return null;
    }
  }

  function createAuthAttemptId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }

  function readOrCreateAuthFunnelVisitorId() {
    try {
      let value = validAnalyticsId(sessionStorage.getItem(AUTH_FUNNEL_VISITOR_KEY));
      if (!value) {
        value = createAuthAttemptId();
        sessionStorage.setItem(AUTH_FUNNEL_VISITOR_KEY, value);
      }
      return value;
    } catch (_) {
      return createAuthAttemptId();
    }
  }

  function beginAuthFunnelAttempt(provider, attribution) {
    const normalizedProvider = provider === 'telegram' || provider === 'email' ? provider : 'google';
    const sourceAttribution = attribution || readSignupAttributionStart() || {};
    const campaign = readCampaignAttribution() || {};
    const visitorId = validAnalyticsId(sourceAttribution.visitorId)
      || readExistingAnalyticsVisitorId()
      || readOrCreateAuthFunnelVisitorId();
    const sessionId = validAnalyticsId(sourceAttribution.sessionId)
      || readExistingAnalyticsSessionId()
      || readOrCreateAuthFunnelVisitorId();
    const attempt = {
      attemptId: createAuthAttemptId(),
      visitorId: visitorId,
      sessionId: sessionId,
      provider: normalizedProvider,
      source: sourceAttribution.source === 'course_arm' || sourceAttribution.source === 'course_ru'
        ? sourceAttribution.source
        : 'index',
      utmSource: cleanCampaignValue(sourceAttribution.utmSource || campaign.utmSource, 500),
      utmMedium: cleanCampaignValue(sourceAttribution.utmMedium || campaign.utmMedium, 500),
      utmCampaign: cleanCampaignValue(sourceAttribution.utmCampaign || campaign.utmCampaign, 500),
      utmContent: cleanCampaignValue(sourceAttribution.utmContent || campaign.utmContent, 500),
      utmTerm: cleanCampaignValue(sourceAttribution.utmTerm || campaign.utmTerm, 500),
      landingPage: cleanCampaignValue(sourceAttribution.landingPage || campaign.landingPage, 2000),
      startedAt: Date.now()
    };
    try {
      localStorage.setItem(AUTH_FUNNEL_PENDING_KEY, JSON.stringify(attempt));
    } catch (_) {}
    return attempt;
  }

  function readAuthFunnelAttempt() {
    try {
      const value = JSON.parse(localStorage.getItem(AUTH_FUNNEL_PENDING_KEY) || 'null');
      if (!value || !Number.isFinite(Number(value.startedAt))) return null;
      if (Date.now() - Number(value.startedAt) > AUTH_FUNNEL_MAX_AGE_MS) {
        localStorage.removeItem(AUTH_FUNNEL_PENDING_KEY);
        return null;
      }
      const visitorId = validAnalyticsId(value.visitorId);
      const attemptId = validAnalyticsId(value.attemptId);
      if (!visitorId || !attemptId) return null;
      return {
        attemptId: attemptId,
        visitorId: visitorId,
        sessionId: validAnalyticsId(value.sessionId),
        provider: value.provider === 'telegram' || value.provider === 'email' ? value.provider : 'google',
        source: value.source === 'course_arm' || value.source === 'course_ru'
          ? value.source
          : 'index',
        utmSource: cleanCampaignValue(value.utmSource, 500),
        utmMedium: cleanCampaignValue(value.utmMedium, 500),
        utmCampaign: cleanCampaignValue(value.utmCampaign, 500),
        utmContent: cleanCampaignValue(value.utmContent, 500),
        utmTerm: cleanCampaignValue(value.utmTerm, 500),
        landingPage: cleanCampaignValue(value.landingPage, 2000),
        startedAt: Number(value.startedAt)
      };
    } catch (_) {
      return null;
    }
  }

  function clearAuthFunnelAttempt() {
    try {
      localStorage.removeItem(AUTH_FUNNEL_PENDING_KEY);
    } catch (_) {}
  }

  function authCallbackErrorReason() {
    try {
      const query = new URLSearchParams(AUTH_CALLBACK_SEARCH_SNAPSHOT);
      const hash = new URLSearchParams(String(AUTH_CALLBACK_HASH_SNAPSHOT).replace(/^#/, ''));
      return String(
        query.get('error_description') || query.get('error_code') || query.get('error') ||
        hash.get('error_description') || hash.get('error_code') || hash.get('error') || ''
      ).replace(/\+/g, ' ').trim().slice(0, 500);
    } catch (_) {
      return '';
    }
  }

  function authCallbackWasReceived() {
    const attempt = readAuthFunnelAttempt();
    if (!attempt) return false;
    try {
      const queryPart = String(AUTH_CALLBACK_SEARCH_SNAPSHOT).replace(/^\?/, '');
      const hashPart = String(AUTH_CALLBACK_HASH_SNAPSHOT).replace(/^#/, '');
      const params = new URLSearchParams(
        [queryPart, hashPart].filter(Boolean).join('&')
      );
      if (
        params.has('code') || params.has('access_token') || params.has('refresh_token') ||
        params.has('error') || params.has('error_code') || params.has('error_description') ||
        String(AUTH_CALLBACK_HASH_SNAPSHOT).indexOf('sb=') !== -1
      ) return true;
      const referrer = String(AUTH_CALLBACK_REFERRER_SNAPSHOT);
      return /supabase\.co|accounts\.google\.com|oauth\.telegram\.org/i.test(referrer)
        && (location.pathname === '/index.html' || location.pathname === '/');
    } catch (_) {
      return false;
    }
  }

  async function recordAuthFunnelEvent(eventName, attempt, options) {
    const activeAttempt = attempt || readAuthFunnelAttempt();
    if (!activeAttempt || !activeAttempt.visitorId || !activeAttempt.attemptId) return false;
    const details = options || {};
    const auth = readAnalyticsAuth();
    const userId = details.userId || null;
    const useAuthenticatedToken = Boolean(userId && auth && auth.accessToken && auth.userId === userId);
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(function () { controller.abort(); }, 1400) : null;
    try {
      const response = await fetch(
        `${SUPABASE_URL}/rest/v1/auth_funnel_events`,
        {
          method: 'POST',
          keepalive: true,
          signal: controller ? controller.signal : undefined,
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${useAuthenticatedToken ? auth.accessToken : SUPABASE_ANON_KEY}`,
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify({
            attempt_id: activeAttempt.attemptId,
            visitor_id: activeAttempt.visitorId,
            session_id: activeAttempt.sessionId,
            event_name: eventName,
            auth_provider: activeAttempt.provider,
            signup_source: activeAttempt.source,
            page_path: `${location.pathname || '/'}${location.search || ''}`.slice(0, 300),
            utm_source: activeAttempt.utmSource,
            utm_medium: activeAttempt.utmMedium,
            utm_campaign: activeAttempt.utmCampaign,
            utm_content: activeAttempt.utmContent,
            utm_term: activeAttempt.utmTerm,
            landing_page: activeAttempt.landingPage,
            error_reason: details.errorReason
              ? String(details.errorReason).replace(/\s+/g, ' ').trim().slice(0, 500)
              : null,
            user_id: userId
          })
        }
      );
      if (!response.ok) {
        console.warn(`Hansora auth funnel event write failed (${eventName}):`, response.status);
      }
      return response.ok;
    } catch (_) {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function registrationCompletedEventWasRecorded(attempt) {
    if (!attempt || !attempt.attemptId) return false;
    try {
      return localStorage.getItem(`${REGISTRATION_COMPLETED_EVENT_PREFIX}${attempt.attemptId}`) === '1';
    } catch (_) {
      return false;
    }
  }

  async function recordRegistrationCompletedOnce(attempt, userId) {
    if (!attempt || !attempt.attemptId) return false;
    if (registrationCompletedEventWasRecorded(attempt)) return true;
    const attemptId = attempt.attemptId;
    const pendingWrite = registrationCompletionPromises.get(attemptId);
    if (pendingWrite) return pendingWrite;

    const write = recordAuthFunnelEvent(
      'registration_completed',
      attempt,
      { userId: userId }
    ).then(function (recorded) {
      if (recorded) {
        try {
          localStorage.setItem(`${REGISTRATION_COMPLETED_EVENT_PREFIX}${attemptId}`, '1');
        } catch (_) {}
      }
      return recorded;
    }).finally(function () {
      if (registrationCompletionPromises.get(attemptId) === write) {
        registrationCompletionPromises.delete(attemptId);
      }
    });

    registrationCompletionPromises.set(attemptId, write);
    return write;
  }

  async function recordAuthFunnelFailure(error, attempt, userId) {
    const detail = error && error.message ? error.message : error || 'Authentication was not completed';
    await recordAuthFunnelEvent('auth_failed', attempt, {
      userId: userId || null,
      errorReason: detail
    });
    clearAuthFunnelAttempt();
  }

  async function captureAuthCallbackArrival() {
    const attempt = readAuthFunnelAttempt();
    if (!attempt || !authCallbackWasReceived()) return false;
    restoreExistingAnalyticsSessionId(attempt.sessionId);
    await recordAuthFunnelEvent('auth_callback_received', attempt);
    const errorReason = authCallbackErrorReason();
    if (errorReason) {
      await recordAuthFunnelFailure(errorReason, attempt);
      return true;
    }
    return true;
  }

  function removeAnalyticsConsentBanner() {
    const banner = document.getElementById('hansoraAnalyticsConsent');
    const style = document.getElementById('hansoraAnalyticsConsentStyles');
    if (banner) banner.remove();
    if (style) style.remove();
  }

  function injectAnalyticsConsentBanner() {
    if (analyticsConsentMode === 'pending') return;
    if (currentUser || readCache('loggedIn') === '1') return;
    if (readAnalyticsConsent()) return;
    if (document.getElementById('hansoraAnalyticsConsent')) return;

    const style = document.createElement('style');
    style.id = 'hansoraAnalyticsConsentStyles';
    style.textContent = `
      #hansoraAnalyticsConsent {
        position: fixed;
        left: 18px;
        bottom: 18px;
        z-index: 2147483646;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        width: min(410px, calc(100vw - 36px));
        padding: 13px 14px 13px 16px;
        border: 1px solid rgba(139,92,246,.38);
        border-radius: 16px 16px 16px 5px;
        background:
          linear-gradient(135deg,rgba(99,102,241,.16),transparent 52%),
          rgba(7,10,22,.96);
        color: #f8fafc;
        box-shadow: 0 16px 45px rgba(0,0,0,.42),0 0 28px rgba(99,102,241,.11);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        font-family: system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
        overflow: hidden;
        animation: hansoraConsentIn .28s ease-out both;
      }
      #hansoraAnalyticsConsent::before {
        content:"";
        position:absolute;
        top:-34px;
        right:-34px;
        width:82px;
        height:82px;
        border-radius:24px;
        transform:rotate(28deg);
        background:linear-gradient(135deg,rgba(139,92,246,.78),rgba(56,189,248,.30));
        opacity:.36;
        pointer-events:none;
      }
      #hansoraAnalyticsConsent p {
        margin: 0;
        position:relative;
        z-index:1;
        font-size: 12.5px;
        line-height: 1.4;
        color: rgba(248,250,252,.78);
      }
      #hansoraAnalyticsConsent strong { color: #fff; }
      .hansora-analytics-consent-actions {
        display: flex;
        position:relative;
        z-index:1;
        flex: 0 0 auto;
        gap: 7px;
      }
      .hansora-analytics-consent-actions button {
        min-height: 34px;
        padding: 0 12px;
        border-radius: 999px;
        border: 1px solid rgba(255,255,255,.18);
        color: #fff;
        font: inherit;
        font-size: 12px;
        font-weight: 750;
        cursor: pointer;
      }
      #hansoraAnalyticsReject { background: rgba(255,255,255,.06); }
      #hansoraAnalyticsAccept {
        border-color: transparent;
        background: linear-gradient(135deg,#6366f1,#8b5cf6);
      }
      @keyframes hansoraConsentIn {
        from { opacity:0; transform:translate3d(-8px,10px,0); }
        to { opacity:1; transform:translate3d(0,0,0); }
      }
      @media (max-width: 640px) {
        #hansoraAnalyticsConsent {
          left:12px;
          bottom:12px;
          width:calc(100vw - 24px);
          gap:10px;
          padding:12px;
        }
        #hansoraAnalyticsConsent p { font-size:12px; }
        .hansora-analytics-consent-actions button { min-height:32px; padding:0 10px; }
      }
    `;
    document.head.appendChild(style);

    const banner = document.createElement('section');
    banner.id = 'hansoraAnalyticsConsent';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', copy('analyticsAria'));
    const consentRequired = analyticsConsentMode === 'consent_required';
    banner.innerHTML = `
      <p>${consentRequired ? copy('analyticsQuestion') : copy('analyticsNotice')}</p>
      <div class="hansora-analytics-consent-actions">
        <button id="hansoraAnalyticsReject" type="button">${copy('reject')}</button>
        <button id="hansoraAnalyticsAccept" type="button">${consentRequired ? copy('acceptAnalytics') : copy('continue')}</button>
      </div>
    `;
    document.body.appendChild(banner);

    const closeBanner = function () {
      banner.remove();
      style.remove();
    };
    banner.querySelector('#hansoraAnalyticsReject').addEventListener('click', function () {
      writeAnalyticsConsent('rejected');
      closeBanner();
    });
    banner.querySelector('#hansoraAnalyticsAccept').addEventListener('click', function () {
      writeAnalyticsConsent('accepted');
      analyticsVisitorId();
      closeBanner();
    });
  }

  async function initializeRegionalAnalyticsConsent() {
    try {
      const response = await fetch('/.netlify/functions/analytics-region', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Accept': 'application/json' }
      });
      if (!response.ok) throw new Error(`analytics_region_${response.status}`);
      const result = await response.json();
      analyticsConsentMode = result && result.consentRequired === true
        ? 'consent_required'
        : 'opt_out';
    } catch (_) {
      // Requested behavior: unknown or unavailable location uses opt-out mode.
      analyticsConsentMode = 'opt_out';
    }
    injectAnalyticsConsentBanner();
  }

  function refreshAnalyticsAuthCache() {
    analyticsAuthCache = null;
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!/^sb-.*-auth-token$/.test(key || '')) continue;
        const value = JSON.parse(localStorage.getItem(key) || '{}');
        const session = value.currentSession || value.session || value;
        const user = session.user || value.user || {};
        if (session.access_token && user.id) {
          analyticsAuthCache = {
            accessToken: session.access_token,
            userId: user.id,
            email: user.email || null
          };
          break;
        }
      }
    } catch (_) {}
    window.__hansoraAnalyticsAuth = analyticsAuthCache;
    return analyticsAuthCache;
  }

  function readAnalyticsAuth() {
    return analyticsAuthCache || window.__hansoraAnalyticsAuth || null;
  }

  function clickDestination(element) {
    const raw = element && element.getAttribute ? element.getAttribute('href') || '' : '';
    if (!raw || raw.charAt(0) === '#') return raw.slice(0, 180) || null;
    try {
      const url = new URL(raw, location.href);
      return url.origin === location.origin
        ? `${url.pathname}${url.hash}`.slice(0, 300)
        : `${url.origin}${url.pathname}`.slice(0, 300);
    } catch (_) {
      return raw.slice(0, 300);
    }
  }

  function analyticsSessionId() {
    try {
      let value = sessionStorage.getItem(ANALYTICS_SESSION_ID_KEY);
      if (!value) {
        value = window.crypto && typeof window.crypto.randomUUID === 'function'
          ? window.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        sessionStorage.setItem(ANALYTICS_SESSION_ID_KEY, value);
      }
      return value;
    } catch (_) {
      return null;
    }
  }

  function bindGlobalClickTracking() {
    if (window.__hansoraGlobalClickTrackingBound) return;
    window.__hansoraGlobalClickTrackingBound = true;
    refreshAnalyticsAuthCache();
    window.addEventListener('storage', function (event) {
      if (/^sb-.*-auth-token$/.test(event.key || '')) refreshAnalyticsAuthCache();
    });

    document.addEventListener('click', function (event) {
      try {
        const target = event.target && event.target.closest
          ? event.target.closest('a,button,[role="button"]')
          : null;
        if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;

        const auth = readAnalyticsAuth();
        const isRegisteredUser = Boolean(auth && auth.userId && auth.accessToken);
        const visitorId = isRegisteredUser ? null : analyticsVisitorId();
        if (!isRegisteredUser && !visitorId) return;

        const label = String(
          target.getAttribute('aria-label') ||
          target.getAttribute('title') ||
          target.textContent ||
          target.id ||
          'unlabeled'
        ).replace(/\s+/g, ' ').trim().slice(0, 180);

        const tableName = isRegisteredUser ? 'click_events' : 'anonymous_click_events';
        const authorizationToken = isRegisteredUser ? auth.accessToken : SUPABASE_ANON_KEY;
        const payload = isRegisteredUser
          ? {
              user_id: auth.userId,
              email: auth.email,
              visitor_id: readExistingAnalyticsVisitorId(),
              event_name: 'click',
              element_type: String(target.tagName || '').toLowerCase() || null,
              element_id: String(target.id || '').slice(0, 180) || null,
              element_label: label || 'unlabeled',
              destination: clickDestination(target),
              page_path: `${location.pathname}${location.hash || ''}`.slice(0, 300),
              session_id: analyticsSessionId(),
              device_type: window.matchMedia && window.matchMedia('(max-width: 900px)').matches
                ? 'mobile'
                : 'desktop'
            }
          : {
              visitor_id: visitorId,
              session_id: analyticsSessionId(),
              event_name: 'click',
              element_type: String(target.tagName || '').toLowerCase() || null,
              element_id: String(target.id || '').slice(0, 180) || null,
              element_label: label || 'unlabeled',
              destination: clickDestination(target),
              page_path: `${location.pathname}${location.hash || ''}`.slice(0, 300),
              device_type: window.matchMedia && window.matchMedia('(max-width: 900px)').matches
                ? 'mobile'
                : 'desktop',
              consent_version: ANALYTICS_CONSENT_VERSION
            };

        fetch(`${SUPABASE_URL}/rest/v1/${tableName}`, {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${authorizationToken}`,
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify(payload)
        }).catch(function () {});
      } catch (_) {}
    }, true);
  }

  async function recordRegisteredClickEvent(eventName, details) {
    const eventDetails = details || {};
    let auth = readAnalyticsAuth();
    if (!auth || !auth.userId || !auth.accessToken) {
      refreshAnalyticsAuthCache();
      auth = readAnalyticsAuth();
    }
    if ((!auth || !auth.userId || !auth.accessToken) && sb && sb.auth) {
      try {
        const { data } = await sb.auth.getSession();
        const activeSession = data && data.session ? data.session : null;
        if (activeSession && activeSession.access_token && activeSession.user && activeSession.user.id) {
          auth = {
            accessToken: activeSession.access_token,
            userId: activeSession.user.id,
            email: activeSession.user.email || null
          };
          analyticsAuthCache = auth;
          window.__hansoraAnalyticsAuth = auth;
        }
      } catch (_) {}
    }
    if (!auth || !auth.userId || !auth.accessToken) return Promise.resolve(false);

    const target = eventDetails.target || null;
    const eventLabel = String(eventName || 'course_event').slice(0, 80);
    const eventDescription = String(eventDetails.label || '').replace(/\s+/g, ' ').trim();
    const payload = {
      user_id: auth.userId,
      email: auth.email,
      visitor_id: readExistingAnalyticsVisitorId(),
      event_name: 'click',
      element_type: String(
        eventDetails.elementType || (target && target.tagName) || 'course_preview'
      ).toLowerCase().slice(0, 80),
      element_id: String(
        eventDetails.elementId || (target && target.id) || ''
      ).slice(0, 180) || null,
      element_label: `${eventLabel}${eventDescription ? ` | ${eventDescription}` : ''}`.slice(0, 180),
      destination: eventDetails.destination || clickDestination(target),
      page_path: `${location.pathname}${location.hash || ''}`.slice(0, 300),
      session_id: analyticsSessionId(),
      device_type: window.matchMedia && window.matchMedia('(max-width: 900px)').matches
        ? 'mobile'
        : 'desktop'
    };

    try {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/click_events`, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${auth.accessToken}`,
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify(payload)
      });
      if (!response.ok) {
        console.warn(`Hansora course event write failed (${eventLabel}):`, response.status);
      }
      return response.ok;
    } catch (error) {
      console.warn(`Hansora course event write failed (${eventLabel}):`, error);
      return false;
    }
  }

  function bindCourseLessonFunnelTracking() {
    if (window.__hansoraCourseLessonTrackingBound) return;
    const coursePath = normalizeAiCoursePath(location.pathname);
    if (coursePath !== '/course_arm' && coursePath !== '/course_ru') return;

    const playerWrap = document.getElementById('playerWrap');
    const pricingModal = document.getElementById('creditsModal');
    const practiceOfferModal = document.getElementById('practiceOfferModal');
    if (!playerWrap || !pricingModal) return;

    window.__hansoraCourseLessonTrackingBound = true;
    let activeVideoTracker = null;
    let activeNextCoursesOffer = null;
    let activePracticeOffer = null;
    const courseKey = coursePath.slice(1);

    function lessonNumber() {
      const value = Number(playerWrap.dataset.courseLesson || '0');
      return Number.isInteger(value) && value >= 1 && value <= 6 ? value : 0;
    }

    function videoElementId(number) {
      return `course_video_lesson_${number}`;
    }

    function recordVideoEvent(eventName, tracker, label) {
      if (!tracker || !tracker.lessonNumber) return;
      recordRegisteredClickEvent(eventName, {
        elementType: 'video',
        elementId: videoElementId(tracker.lessonNumber),
        label: `${coursePath} lesson ${tracker.lessonNumber}: ${label}`
      });
    }

    function updateProgress(tracker, currentTime, duration) {
      if (!tracker || tracker.completed) return;
      const seconds = Number(currentTime);
      const total = Number(duration);
      if (!Number.isFinite(seconds) || !Number.isFinite(total) || total <= 0) return;
      tracker.lastProgress = Math.max(
        tracker.lastProgress,
        Math.max(0, Math.min(100, Math.round((seconds / total) * 100)))
      );
      [25, 50, 75].forEach(function (checkpoint) {
        if (tracker.lastProgress < checkpoint || tracker.checkpoints.has(checkpoint)) return;
        tracker.checkpoints.add(checkpoint);
        recordVideoEvent(`video_${checkpoint}`, tracker, `video reached ${checkpoint}%`);
      });
    }

    function markStarted(tracker) {
      if (!tracker || tracker.started) return;
      tracker.started = true;
      recordVideoEvent('video_started', tracker, 'video playback started');
    }

    function markCompleted(tracker) {
      if (!tracker || tracker.completed) return;
      markStarted(tracker);
      tracker.completed = true;
      tracker.lastProgress = 100;
      recordVideoEvent('video_completed', tracker, 'video reached the end (100%)');
    }

    function abandonActiveVideo(reason) {
      const tracker = activeVideoTracker;
      if (!tracker || !tracker.started || tracker.completed || tracker.abandoned) return;
      tracker.abandoned = true;
      recordVideoEvent(
        'video_abandoned',
        tracker,
        `video left before completion at ${tracker.lastProgress}% (${reason})`
      );
    }

    function createTracker(media, number, kind) {
      if (!media || media.__hansoraCourseVideoTrackingBound || !number) return null;
      abandonActiveVideo('lesson_changed');
      media.__hansoraCourseVideoTrackingBound = true;
      const tracker = {
        media: media,
        lessonNumber: number,
        kind: kind,
        checkpoints: new Set(),
        started: false,
        completed: false,
        abandoned: false,
        lastProgress: 0
      };
      activeVideoTracker = tracker;
      return tracker;
    }

    function bindNativeVideo(video, number) {
      const tracker = createTracker(video, number, 'native');
      if (!tracker) return;
      video.addEventListener('play', function () { markStarted(tracker); });
      video.addEventListener('timeupdate', function () {
        updateProgress(tracker, video.currentTime, video.duration);
      });
      video.addEventListener('ended', function () { markCompleted(tracker); });
    }

    function bindBunnyVideo(iframe, number, attempt) {
      if (!iframe || iframe.__hansoraCourseVideoTrackingBound) return;
      if (!window.playerjs || typeof window.playerjs.Player !== 'function') {
        if ((attempt || 0) < 20) {
          setTimeout(function () { bindBunnyVideo(iframe, number, (attempt || 0) + 1); }, 150);
        }
        return;
      }
      const tracker = createTracker(iframe, number, 'bunny');
      if (!tracker) return;
      try {
        const player = new window.playerjs.Player(iframe.id || 'bunnyPlayer');
        tracker.player = player;
        player.on('play', function () { markStarted(tracker); });
        player.on('timeupdate', function (data) {
          const details = data || {};
          updateProgress(
            tracker,
            details.seconds != null ? details.seconds : details.currentTime,
            details.duration
          );
        });
        player.on('ended', function () { markCompleted(tracker); });
      } catch (error) {
        iframe.__hansoraCourseVideoTrackingBound = false;
        if (activeVideoTracker === tracker) activeVideoTracker = null;
        console.warn('Hansora course video tracking could not bind:', error);
        if ((attempt || 0) < 20) {
          setTimeout(function () { bindBunnyVideo(iframe, number, (attempt || 0) + 1); }, 150);
        }
      }
    }

    function bindCurrentCourseVideo() {
      const number = lessonNumber();
      if (!number) return;
      const nativeVideo = playerWrap.querySelector('video');
      if (nativeVideo) {
        bindNativeVideo(nativeVideo, number);
        return;
      }
      const bunnyIframe = playerWrap.querySelector('#bunnyPlayer');
      if (bunnyIframe) bindBunnyVideo(bunnyIframe, number, 0);
    }

    function closeNextCoursesOffer(method) {
      if (!activeNextCoursesOffer || !pricingModal.classList.contains('open')) return;
      const offer = activeNextCoursesOffer;
      activeNextCoursesOffer = null;
      recordRegisteredClickEvent('next_courses_offer_closed', {
        elementType: 'modal',
        elementId: 'creditsModal',
        label: `Next courses offer closed (${method}); source=${offer.reason}; lesson=${offer.lessonNumber}`
      });
    }

    function practiceEventName(lesson, action) {
      return `${courseKey}_video_${lesson}_practice_offer_${action}`;
    }

    function recordPracticeOfferAction(action, method, target) {
      if (!activePracticeOffer) return;
      const offer = activePracticeOffer;
      const credits = target && target.dataset ? String(target.dataset.credits || '') : '';
      if (action !== 'shown') activePracticeOffer = null;
      recordRegisteredClickEvent(practiceEventName(offer.lessonNumber, action), {
        target: target || null,
        elementType: action === 'buy_clicked' || action === 'next_clicked' ? 'button' : 'modal',
        elementId: 'practiceOfferModal',
        label: `${coursePath} video ${offer.lessonNumber} practice offer ${action}${method ? ` (${method})` : ''}; source=${offer.reason}${credits ? `; credits=${credits}` : ''}`
      });
    }

    window.addEventListener('hansora:course-practice-offer-open', function (event) {
      const detail = event && event.detail ? event.detail : {};
      const number = Number(detail.lessonNumber || lessonNumber() || 1);
      if (!Number.isInteger(number) || number < 1 || number > 3) return;
      activePracticeOffer = { lessonNumber: number, reason: String(detail.reason || 'unknown') };
      recordPracticeOfferAction('shown');
    });

    window.addEventListener('hansora:course-offer-open', function (event) {
      const detail = event && event.detail ? event.detail : {};
      const number = Number(detail.lessonNumber || lessonNumber() || 1);
      const reason = String(detail.reason || 'unknown');
      activeNextCoursesOffer = { lessonNumber: number, reason: reason };
      recordRegisteredClickEvent('next_courses_offer_shown', {
        elementType: 'modal',
        elementId: 'creditsModal',
        label: `Next courses offer shown; source=${reason}; lesson=${number}`
      });
    });

    document.addEventListener('click', function (event) {
      const target = event.target && event.target.closest ? event.target : null;
      if (!target) return;
      if (activePracticeOffer) {
        const practiceClose = target.closest('[data-close-practice-offer]');
        const practiceBackdrop = practiceOfferModal && target === practiceOfferModal;
        const practiceBuy = target.closest('[data-practice-offer-buy]');
        const practiceNext = target.closest('[data-practice-offer-next]');
        if (practiceBuy) recordPracticeOfferAction('buy_clicked', '', practiceBuy);
        else if (practiceNext) recordPracticeOfferAction('next_clicked', '', practiceNext);
        else if (practiceClose || practiceBackdrop) recordPracticeOfferAction('closed', practiceClose ? 'x' : 'backdrop', practiceClose || target);
      }
      const closeButton = target.closest('[data-close-modal]');
      const clickedBackdrop = target.classList && target.classList.contains('modal');
      if (closeButton || clickedBackdrop) {
        closeNextCoursesOffer(closeButton ? 'x' : 'backdrop');
      }

      const buyButton = target.closest('.buy');
      if (activeNextCoursesOffer && buyButton && buyButton.closest('#creditsModal')) {
        const offer = activeNextCoursesOffer;
        activeNextCoursesOffer = null;
        recordRegisteredClickEvent('next_courses_offer_buy_clicked', {
          target: buyButton,
          elementType: 'button',
          elementId: 'creditsModal',
          label: `Next courses offer Buy clicked: ${buyButton.dataset.credits || 'unknown'} credits; source=${offer.reason}; lesson=${offer.lessonNumber}`
        });
      }
    }, true);

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (activePracticeOffer && practiceOfferModal && practiceOfferModal.classList.contains('open')) {
        recordPracticeOfferAction('closed', 'escape');
      }
      closeNextCoursesOffer('escape');
    }, true);

    const playerObserver = new MutationObserver(function () {
      setTimeout(bindCurrentCourseVideo, 0);
    });
    playerObserver.observe(playerWrap, { childList: true, subtree: true });
    bindCurrentCourseVideo();

    window.addEventListener('pagehide', function () {
      abandonActiveVideo('page_left');
      if (activePracticeOffer && practiceOfferModal && practiceOfferModal.classList.contains('open')) {
        recordPracticeOfferAction('abandoned', 'page_left');
      }
      if (!activeNextCoursesOffer || !pricingModal.classList.contains('open')) return;
      const offer = activeNextCoursesOffer;
      activeNextCoursesOffer = null;
      recordRegisteredClickEvent('next_courses_offer_abandoned', {
        elementType: 'modal',
        elementId: 'creditsModal',
        label: `User left while next courses offer was open; source=${offer.reason}; lesson=${offer.lessonNumber}`
      });
    });
  }

  function getAffiliateRefFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search || '');
      const rawRef = params.get('ref') || params.get('affiliate') || params.get('affiliate_ref') || '';
      return normalizeAffiliateRef(rawRef);
    } catch (_) {
      return '';
    }
  }

  function normalizeAffiliateRef(value) {
    return String(value || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64).toUpperCase();
  }

  function writeAffiliateCookie(ref) {
    try {
      const secure = location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${AFFILIATE_COOKIE_NAME}=${encodeURIComponent(ref)}; Max-Age=${AFFILIATE_REF_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
    } catch (_) {}
  }

  function readAffiliateCookie() {
    try {
      const prefix = `${AFFILIATE_COOKIE_NAME}=`;
      const parts = String(document.cookie || '').split(';');
      for (const part of parts) {
        const value = part.trim();
        if (value.indexOf(prefix) === 0) return normalizeAffiliateRef(decodeURIComponent(value.slice(prefix.length)));
      }
    } catch (_) {}
    return '';
  }

  function clearAffiliateCookie() {
    try {
      const secure = location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${AFFILIATE_COOKIE_NAME}=; Max-Age=0; Path=/; SameSite=Lax${secure}`;
    } catch (_) {}
  }

  function clearStoredAffiliateRef() {
    try {
      localStorage.removeItem(AFFILIATE_REF_KEY);
      localStorage.removeItem(AFFILIATE_PENDING_KEY);
    } catch (_) {}
    try {
      sessionStorage.removeItem(AFFILIATE_REF_KEY);
    } catch (_) {}
    clearAffiliateCookie();
  }

  function stripAffiliateRefFromCurrentUrl() {
    try {
      const url = new URL(location.href);
      const before = url.href;
      url.searchParams.delete('ref');
      url.searchParams.delete('affiliate');
      url.searchParams.delete('affiliate_ref');
      if (url.href !== before && history && history.replaceState) {
        history.replaceState(history.state, document.title, `${url.pathname}${url.search}${url.hash}`);
      }
    } catch (_) {}
  }

  function stripAffiliateRefFromLinks() {
    try {
      document.querySelectorAll('a[href]').forEach(function (link) {
        const raw = link.getAttribute('href') || '';
        if (!raw || raw.charAt(0) === '#') return;
        const url = new URL(raw, location.origin);
        if (url.origin !== location.origin) return;
        const before = `${url.pathname}${url.search}${url.hash}`;
        url.searchParams.delete('ref');
        url.searchParams.delete('affiliate');
        url.searchParams.delete('affiliate_ref');
        const after = `${url.pathname}${url.search}${url.hash}`;
        if (after !== before) link.setAttribute('href', after);
      });
    } catch (_) {}
  }

  function rememberAffiliateRef(ref, source) {
    const code = normalizeAffiliateRef(ref);
    if (!code) return '';

    const pending = {
      code,
      source: source || 'url',
      captured_at: new Date().toISOString(),
      landing_path: `${location.pathname || '/'}${location.search || ''}`,
      landing_url: location.href
    };

    try {
      localStorage.setItem(AFFILIATE_REF_KEY, code);
      localStorage.setItem(AFFILIATE_PENDING_KEY, JSON.stringify(pending));
    } catch (_) {}

    try {
      sessionStorage.setItem(AFFILIATE_REF_KEY, code);
    } catch (_) {}

    writeAffiliateCookie(code);
    return code;
  }

  function captureAffiliateRef() {
    const ref = getAffiliateRefFromUrl();
    if (ref) {
      rememberAffiliateRef(ref, 'url');
    }
    return ref;
  }

  function getStoredAffiliateRef() {
    const urlRef = getAffiliateRefFromUrl();
    if (urlRef) return rememberAffiliateRef(urlRef, 'url');

    try {
      const localRef = normalizeAffiliateRef(localStorage.getItem(AFFILIATE_REF_KEY));
      if (localRef) return localRef;
    } catch (_) {}

    try {
      const sessionRef = normalizeAffiliateRef(sessionStorage.getItem(AFFILIATE_REF_KEY));
      if (sessionRef) {
        rememberAffiliateRef(sessionRef, 'session');
        return sessionRef;
      }
    } catch (_) {}

    const cookieRef = readAffiliateCookie();
    if (cookieRef) {
      rememberAffiliateRef(cookieRef, 'cookie');
      return cookieRef;
    }

    return '';
  }

  function getPendingAffiliateRef(user) {
    try {
      const pending = JSON.parse(localStorage.getItem(AFFILIATE_PENDING_KEY) || '{}');
      if (!pending || !pending.code) return getStoredAffiliateRef();
      if (user && pending.user_id && pending.user_id !== user.id) return '';
      return normalizeAffiliateRef(pending.code);
    } catch (_) {
      return getStoredAffiliateRef();
    }
  }

  function markAffiliateRegistered(user, code) {
    const ref = normalizeAffiliateRef(code);
    if (!user || !user.id || !ref) return;
    try {
      localStorage.setItem(`${AFFILIATE_DONE_PREFIX}${user.id}.${ref}`, '1');
      const pending = JSON.parse(localStorage.getItem(AFFILIATE_PENDING_KEY) || '{}');
      if (!pending.user_id || pending.user_id === user.id) {
        localStorage.removeItem(AFFILIATE_PENDING_KEY);
      }
      localStorage.removeItem(AFFILIATE_REF_KEY);
    } catch (_) {}
    clearStoredAffiliateRef();
    stripAffiliateRefFromCurrentUrl();
    stripAffiliateRefFromLinks();
  }

  async function registerAffiliateReferral(user, code) {
    const ref = normalizeAffiliateRef(code || getPendingAffiliateRef(user) || getStoredAffiliateRef());
    if (!sb || !user || !user.id || !ref) return;

    try {
      if (localStorage.getItem(`${AFFILIATE_DONE_PREFIX}${user.id}.${ref}`)) return;
    } catch (_) {}

    try {
      const { data: referrer, error: accountError } = await sb
        .from('affiliate_accounts')
        .select('user_id, affiliate_code')
        .eq('affiliate_code', ref)
        .maybeSingle();

      if (accountError) throw accountError;
      if (!referrer || !referrer.user_id || referrer.user_id === user.id) return;

      const { data: existing, error: existingError } = await sb
        .from('affiliate_referrals')
        .select('id')
        .eq('referred_user_id', user.id)
        .maybeSingle();

      if (existingError) throw existingError;
      if (existing) {
        markAffiliateRegistered(user, ref);
        return;
      }

      const { error: insertError } = await sb.from('affiliate_referrals').insert({
        referrer_user_id: referrer.user_id,
        referred_user_id: user.id,
        affiliate_code: ref,
        status: 'registered'
      });

      if (insertError) throw insertError;
      markAffiliateRegistered(user, ref);
    } catch (affiliateError) {
      console.warn('Affiliate referral registration failed', affiliateError);
    }
  }

  function shouldRedirectWhenLoggedOut() {
    return false;
  }

  function redirectLoggedOutHome() {
    if (!shouldRedirectWhenLoggedOut()) return;
    const target = location.origin ? `${location.origin}${localizedHref('/index.html')}` : localizedHref('/index.html');
    if (location.href !== target) location.href = target;
  }

  const CREDIT_DISPLAY_MULTIPLIER = 10;

  function toDisplayCredits(value) {
    const n = Number(value || 0);
    return Number.isFinite(n) ? Number((n * CREDIT_DISPLAY_MULTIPLIER).toFixed(2)) : 0;
  }

  function formatCredits(value) {
    const n = toDisplayCredits(value);
    return `${Number.isInteger(n) ? n : n.toFixed(2)}⚡`;
  }

  function modelHref(id) {
    return localizedHref(`/search-models.html?model=${encodeURIComponent(id)}`);
  }

  function videoLandingHref(credits) {
    return modelHref(Number(credits || 0) < GROK_VIDEO_CREDIT_THRESHOLD ? 'grok-video' : 'gemini-omni-flash-1-1');
  }

  function updateVideoLandingLink() {
    const link = document.querySelector('[data-hansora-video-landing]');
    if (link) link.setAttribute('href', siteHref(videoLandingHref(currentCredits)));
  }

  function withAffiliateRef(href) {
    if (currentUser && currentUser.id) return href;
    const ref = getStoredAffiliateRef();
    if (!ref || !href || href.charAt(0) === '#') return href;

    try {
      const url = new URL(href, location.origin);
      if (url.origin !== location.origin) return href;
      if (!url.searchParams.get('ref')) url.searchParams.set('ref', ref);
      return `${url.pathname}${url.search}${url.hash}`;
    } catch (_) {
      return href;
    }
  }

  function preserveAffiliateRefOnLink(link) {
    if (!link || currentUser && currentUser.id) return;
    const raw = link.getAttribute('href') || '';
    if (!raw || raw.charAt(0) === '#' || /^(?:mailto:|tel:|javascript:|data:)/i.test(raw)) return;

    const ref = getStoredAffiliateRef();
    if (!ref) return;

    try {
      const url = new URL(raw, location.origin);
      if (url.origin !== location.origin) return;
      if (!url.searchParams.get('ref')) url.searchParams.set('ref', ref);
      link.setAttribute('href', `${url.pathname}${url.search}${url.hash}`);
    } catch (_) {}
  }

  function preserveAffiliateRefAcrossPageLinks() {
    if (currentUser && currentUser.id) return;

    document.querySelectorAll('a[href]').forEach(preserveAffiliateRefOnLink);

    document.addEventListener('click', function (event) {
      const link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
      if (link) preserveAffiliateRefOnLink(link);
    }, true);

    if (window.MutationObserver && document.body) {
      const observer = new MutationObserver(function (records) {
        if (currentUser && currentUser.id) {
          observer.disconnect();
          return;
        }
        records.forEach(function (record) {
          record.addedNodes.forEach(function (node) {
            if (!node || node.nodeType !== 1) return;
            if (node.matches && node.matches('a[href]')) preserveAffiliateRefOnLink(node);
            if (node.querySelectorAll) node.querySelectorAll('a[href]').forEach(preserveAffiliateRefOnLink);
          });
        });
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  function menuIconClass(index) {
    return index % 4 === 0 ? 'blue' : index % 4 === 1 ? 'violet' : index % 4 === 2 ? 'lime' : 'pink';
  }

  function itemHref(item) {
    return siteHref(item.href || modelHref(item.id));
  }

  function itemData(item) {
    return item.id && !item.href ? ` data-hansora-model="${item.id}"` : '';
  }

  function renderMegaIcon(item, index) {
    if (item.logoUrl) {
      return `<span class="hansora-mega-icon has-image"><img src="${item.logoUrl}" alt="" loading="lazy" decoding="async"></span>`;
    }
    return `<span class="hansora-mega-icon ${menuIconClass(index)}">${item.icon}</span>`;
  }

  function renderMegaItems(items, offset) {
    return items.map((item, index) => `
      <a class="hansora-mega-item" href="${itemHref(item)}"${itemData(item)}>
        ${renderMegaIcon(item, index + (offset || 0))}
        <span class="hansora-mega-copy">
          <strong>${item.label}${item.badge ? `<span class="hansora-new-badge">${item.badge}</span>` : ''}</strong>
          <em>${translatedNote(item.note)}</em>
        </span>
      </a>`).join('');
  }

  function renderMegaMenu(config) {
    const sections = config.sections.map((section, sectionIndex) => `
      <section>
        <div class="hansora-mega-eyebrow">${section.title}</div>
        <div class="hansora-mega-grid">${renderMegaItems(section.items, sectionIndex * 2)}</div>
      </section>`).join('');
    return `
      <div class="hansora-mega-menu ${config.className || ''}" role="menu" aria-label="${config.label}">
        ${sections}
      </div>`;
  }

  function renderNavMenu(label, href, config) {
    const triggerData = config && config.videoLanding ? ' data-hansora-video-landing="1"' : '';
    return `
      <span class="hansora-nav-item">
        <a class="hansora-nav-trigger" href="${siteHref(href)}"${triggerData}>${label}</a>
        ${renderMegaMenu(config)}
      </span>`;
  }

  function injectHeaderStyles() {
    if (document.getElementById('hansoraHeaderMegaStyles')) return;
    const style = document.createElement('style');
    style.id = 'hansoraHeaderMegaStyles';
    style.textContent = `
      .nav-links .hansora-nav-item{ position:relative; display:inline-flex; align-items:center; }
      .site-header .shell.nav{ position:relative; }
      .site-header .hansora-feedback-button{ display:inline-flex; align-items:center; justify-content:center; flex:0 0 38px; width:38px; height:38px; padding:8px; border:1px solid rgba(255,255,255,.16); border-radius:12px; background:rgba(255,255,255,.04); color:#bfc4d4; cursor:pointer; }
      .site-header .hansora-feedback-button:hover{ color:#fff; border-color:#a78bfa; background:rgba(167,139,250,.12); }
      .site-header .hansora-feedback-button:focus-visible{ outline:2px solid #a78bfa; outline-offset:3px; }
      .site-header .hansora-feedback-button svg{ width:20px; height:20px; }
      @media (max-width:900px){ .site-header .hansora-feedback-button{ display:none; } }
      .site-header .nav-links{ position:absolute; left:48%; transform:translateX(-50%); }
      html[lang="ru"] .site-header .nav-links, html[lang="hy"] .site-header .nav-links{ left:43.5%; }
      @media (max-width:1400px){ html[lang="ru"] .site-header .nav-links, html[lang="hy"] .site-header .nav-links{ left:40.5%; } }
      /* Visual polish only: glass bar, gradient hairline, softer nav pill, glow on the main button. */
      .site-header{ background:linear-gradient(180deg,rgba(13,15,24,.88),rgba(10,12,19,.74)); -webkit-backdrop-filter:blur(20px) saturate(160%); backdrop-filter:blur(20px) saturate(160%); border-bottom-color:transparent; }
      .site-header::after{ content:""; position:absolute; left:0; right:0; bottom:-1px; height:1px; pointer-events:none; background:linear-gradient(90deg,transparent,rgba(139,92,246,.55) 25%,rgba(56,189,248,.55) 75%,transparent); opacity:.7; }
      .site-header .brand img{ transition:transform .3s ease, filter .3s ease; }
      .site-header .brand:hover img{ transform:rotate(-6deg) scale(1.06); filter:drop-shadow(0 0 16px rgba(139,92,246,.6)); }
      .site-header .nav-links{ background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.02)); border-color:rgba(255,255,255,.09); box-shadow:inset 0 1px 0 rgba(255,255,255,.06), 0 8px 30px rgba(0,0,0,.25); }
      .site-header .nav-links a{ transition:color .18s ease, background .18s ease; }
      .site-header .nav-links a:hover{ background:linear-gradient(180deg,rgba(139,92,246,.16),rgba(56,189,248,.08)); color:#fff; }
      .site-header .btn-primary{ box-shadow:0 8px 26px rgba(99,102,241,.38), inset 0 1px 0 rgba(255,255,255,.25); transition:transform .18s ease, box-shadow .18s ease, filter .18s ease; }
      .site-header .btn-primary:hover{ transform:translateY(-1px); box-shadow:0 12px 34px rgba(99,102,241,.5), inset 0 1px 0 rgba(255,255,255,.3); filter:brightness(1.06); }
      .nav-links .hansora-nav-henshin{ gap:6px; }
      /* Automation button: animated gradient ring (GPU-only transform), hidden on phones where the menu has it. */
      .hansora-automation-btn{ position:relative; isolation:isolate; display:inline-flex; align-items:center; height:40px; padding:0 16px; border-radius:999px; color:#fff; text-decoration:none; font-weight:800; font-size:.86rem; white-space:nowrap; overflow:hidden; box-shadow:0 6px 22px rgba(139,92,246,.28); transition:transform .18s ease, box-shadow .18s ease; }
      .hansora-automation-btn::before{ content:""; position:absolute; z-index:-2; left:50%; top:50%; width:220px; height:220px; margin:-110px 0 0 -110px; background:conic-gradient(from 0deg,#38bdf8,#8b5cf6,#ec4899,#f59e0b,#38bdf8); animation:hansora-auto-spin 4s linear infinite; }
      .hansora-automation-btn::after{ content:""; position:absolute; z-index:-1; inset:1.5px; border-radius:inherit; background:linear-gradient(180deg,#151827,#0d0f19); }
      .hansora-automation-btn:hover{ transform:translateY(-1px); box-shadow:0 10px 30px rgba(139,92,246,.45); }
      @keyframes hansora-auto-spin{ to{ transform:rotate(360deg); } }
      @media (max-width:900px){ .site-header .hansora-automation-btn{ display:none; } }
      @media (min-width:901px) and (max-width:1680px){ html[lang="ru"] .site-header .hansora-automation-btn, html[lang="hy"] .site-header .hansora-automation-btn{ height:36px; padding:0 12px; font-size:.8rem; } }
      @media (min-width:901px) and (max-width:1200px){ .site-header .hansora-automation-btn{ height:36px; padding:0 11px; font-size:.78rem; } }
      @media (min-width:901px) and (max-width:1000px){
        html .site-header .nav-actions{ gap:6px; }
        html .site-header .hansora-feedback-button{ display:none; }
        html[lang] .site-header .hansora-automation-btn{ padding:0 9px; font-size:.74rem; }
        html[lang="ru"] body .site-header .nav-links a, html[lang="hy"] body .site-header .nav-links a{ padding:8px 3px; font-size:.74rem; }
      }
      .hansora-new-badge{ display:inline-flex; align-items:center; margin-left:6px; height:15px; padding:0 5px; border-radius:5px; background:rgba(52,211,153,.16); color:#6ee7b7; font-size:9px; font-weight:900; letter-spacing:.04em; line-height:1; vertical-align:middle; }
      .hansora-top-badge{ display:inline-flex; align-items:center; height:17px; padding:0 6px; border-radius:6px; background:linear-gradient(135deg,#d9ff3d,#a3f05a); color:#0b1203; font-size:10px; font-weight:900; letter-spacing:.02em; line-height:1; box-shadow:0 0 12px rgba(201,255,61,.35); }
      /* Mid-size screens: keep the menu between the logo and the buttons instead of floating over them. */
      @media (min-width:901px){
        .site-header .nav-links{ position:static; transform:none; margin:0 auto; flex:0 1 auto; min-width:0; }
        .site-header .nav-links a{ white-space:nowrap; }
        /* Dropdowns open centred under the whole header so they never run off the left edge. */
        .site-header .nav{ position:relative; }
        .site-header .nav-links .hansora-nav-item{ position:static; }
        .site-header .nav-links .hansora-nav-item:has(> .hansora-mega-compact){ position:relative; }
        .site-header .nav-links .hansora-nav-item:has(> .hansora-mega-image)::before{ content:none; }
        .site-header .nav-links .hansora-nav-trigger{ position:relative; }
        .site-header .nav-links .hansora-nav-trigger::before{ content:""; position:absolute; left:0; right:0; top:100%; height:26px; }
        .site-header .nav-links .hansora-mega-menu{ top:calc(100% + 6px); left:50%; }
      }
      /* Fit every menu item between the logo and the buttons as the screen narrows. */
      @media (min-width:901px) and (max-width:1600px){
        .site-header .nav-links{ gap:1px; }
        .site-header .nav-links a{ padding:8px 9px; font-size:.86rem; }
        .nav-links .hansora-nav-trigger{ gap:6px; }
      }
      @media (min-width:901px){
        html[lang="ru"] .site-header .nav-links a, html[lang="hy"] .site-header .nav-links a{ padding:8px 7px; font-size:.82rem; }
      }
      @media (min-width:901px) and (max-width:1360px){
        .site-header #btnGetStarted{ display:none; }
      }
      @media (min-width:901px) and (max-width:1200px){
        .site-header .nav-links a{ padding:8px 6px; font-size:.8rem; }
        html[lang="ru"] .site-header .nav-links a, html[lang="hy"] .site-header .nav-links a{ padding:8px 5px; font-size:.78rem; }
        .hansora-top-badge{ height:15px; padding:0 4px; font-size:9px; }
      }
      @media (min-width:901px) and (max-width:1120px){
        .site-header .nav-links .hansora-nav-trendlink{ display:none; }
        .site-header .brand span{ display:none; }
        html[lang="ru"] .site-header .nav-links a, html[lang="hy"] .site-header .nav-links a{ padding:8px 4px; font-size:.76rem; }
      }
      .site-header.auth-checking #btnLoginSignup{ visibility:hidden !important; pointer-events:none !important; }
      .site-header .user-menu .hansora-ai-course-button{ width:100%; text-align:left; }
      .hansora-auth-form .hansora-auth-view[hidden]{ display:none !important; }
      .hansora-auth-card{ width:min(460px,calc(100vw - 28px)); }
      .hansora-auth-form .hansora-oauth-stack{ display:grid !important; gap:10px !important; }
      .hansora-auth-form .hansora-auth-divider{
        display:flex;
        align-items:center;
        gap:12px;
        margin:16px 0;
        color:rgba(255,255,255,.46);
        font-size:11px;
        font-weight:800;
        letter-spacing:.16em;
      }
      .hansora-auth-form .hansora-auth-divider::before,
      .hansora-auth-form .hansora-auth-divider::after{ content:""; height:1px; flex:1; background:rgba(255,255,255,.12); }
      .hansora-auth-form .hansora-email-btn{
        display:flex !important;
        align-items:center !important;
        justify-content:center !important;
        gap:10px !important;
        width:100% !important;
        min-height:48px;
        border-color:rgba(167,139,250,.48);
        background:linear-gradient(135deg,rgba(79,70,229,.96),rgba(124,58,237,.96));
        color:#fff;
        box-shadow:0 14px 34px rgba(99,102,241,.24),inset 0 1px 0 rgba(255,255,255,.18);
      }
      .hansora-auth-form .hansora-email-btn:hover{ filter:brightness(1.08); }
      .hansora-auth-form .hansora-email-icon{ display:inline-flex; width:20px; height:20px; flex:0 0 20px; }
      .hansora-auth-form .hansora-email-icon svg{ display:block; width:20px; height:20px; }
      .hansora-auth-form .hansora-auth-fields{ display:grid; gap:10px; }
      .hansora-auth-form .hansora-auth-fields input{
        width:100%;
        min-height:48px;
        padding:0 14px;
        border:1px solid rgba(255,255,255,.16);
        border-radius:12px;
        background:rgba(255,255,255,.055);
        color:#fff;
        font:inherit;
        outline:none;
      }
      .hansora-auth-form .hansora-auth-fields input:focus{ border-color:rgba(139,92,246,.78); box-shadow:0 0 0 3px rgba(139,92,246,.16); }
      .hansora-auth-form .hansora-auth-fields input::placeholder{ color:rgba(255,255,255,.46); }
      .hansora-auth-form .hansora-password-field{ position:relative; }
      .hansora-auth-form .hansora-password-field[hidden]{ display:none !important; }
      .hansora-auth-form .hansora-password-field input{ padding-right:48px; }
      .hansora-auth-form .hansora-password-toggle{
        position:absolute;
        top:50%;
        right:8px;
        width:34px !important;
        min-width:34px !important;
        height:34px !important;
        min-height:34px !important;
        display:grid !important;
        place-items:center;
        transform:translateY(-50%);
        padding:0 !important;
        border:0 !important;
        border-radius:9px !important;
        background:transparent !important;
        color:rgba(255,255,255,.62) !important;
        box-shadow:none !important;
        cursor:pointer;
      }
      .hansora-auth-form .hansora-password-toggle:hover,
      .hansora-auth-form .hansora-password-toggle:focus-visible{ background:rgba(255,255,255,.08) !important; color:#fff !important; }
      .hansora-auth-form .hansora-password-toggle svg{ width:19px; height:19px; pointer-events:none; }
      .hansora-auth-form .hansora-password-toggle.is-visible::after{
        content:"";
        position:absolute;
        width:20px;
        height:2px;
        border-radius:2px;
        background:currentColor;
        transform:rotate(-45deg);
      }
      .hansora-auth-form .hansora-recovery-copy{ margin:0 0 14px; color:rgba(255,255,255,.68); font-size:14px; line-height:1.5; text-align:center; }
      .hansora-auth-form .hansora-auth-primary{ display:block !important; margin-top:14px !important; }
      .hansora-auth-form .hansora-auth-primary .btn{ width:100% !important; min-height:48px !important; }
      .hansora-auth-form .hansora-auth-secondary{
        display:flex !important;
        align-items:center !important;
        justify-content:center !important;
        flex-wrap:wrap !important;
        gap:5px 16px !important;
        margin-top:12px !important;
      }
      .hansora-auth-form .hansora-auth-link{
        width:auto !important;
        min-width:0 !important;
        min-height:0 !important;
        border:0 !important;
        background:transparent !important;
        box-shadow:none !important;
        color:rgba(199,210,254,.88) !important;
        padding:5px 2px !important;
        cursor:pointer;
        font:inherit !important;
        font-size:13px !important;
        line-height:1.35 !important;
        font-weight:700 !important;
        white-space:nowrap;
      }
      .hansora-auth-form .hansora-auth-link:hover{ color:#fff; }
      .hansora-auth-form .hansora-verify-panel{ text-align:center; }
      .hansora-auth-form .hansora-verify-icon{
        display:grid;
        place-items:center;
        width:54px;
        height:54px;
        margin:0 auto 13px;
        border:1px solid rgba(129,140,248,.46);
        border-radius:16px;
        background:linear-gradient(145deg,rgba(99,102,241,.3),rgba(56,189,248,.15));
        color:#c7d2fe;
        box-shadow:0 12px 32px rgba(79,70,229,.18);
      }
      .hansora-auth-form .hansora-verify-icon svg{ width:26px; height:26px; }
      .hansora-auth-form .hansora-verify-copy{ margin:0 0 15px; color:rgba(255,255,255,.7); line-height:1.5; font-size:14px; }
      .hansora-auth-form .hansora-verify-email{ display:block; width:fit-content; max-width:100%; margin:7px auto 0; padding:6px 10px; border-radius:9px; background:rgba(255,255,255,.065); color:#fff; font-weight:800; overflow-wrap:anywhere; }
      .hansora-auth-form #authOtp{ text-align:center; font-size:20px; font-weight:800; letter-spacing:.28em; }
      .hansora-auth-form .hansora-auth-msg:empty{ display:none; }
      .hansora-auth-form .hansora-auth-msg{ display:none; margin:14px 0 0; padding:10px 12px; border-radius:10px; font-size:13px; font-weight:750; line-height:1.4; text-align:left; }
      .hansora-auth-form .hansora-auth-msg.is-error{ display:block !important; color:#fecaca !important; border:1px solid rgba(248,113,113,.52); background:rgba(127,29,29,.3); }
      .hansora-auth-form .hansora-auth-msg.is-success{ display:block !important; color:#bbf7d0 !important; border:1px solid rgba(74,222,128,.4); background:rgba(20,83,45,.3); }
      .hansora-auth-form .hansora-auth-msg.is-info{ display:block !important; color:#dbeafe !important; border:1px solid rgba(96,165,250,.4); background:rgba(30,64,175,.22); }
      .hansora-auth-form .hansora-auth-helper{ margin:12px 0 0; color:rgba(255,255,255,.54); text-align:center; font-size:12px; line-height:1.45; }
      .hansora-auth-form button[disabled]{ opacity:.64; cursor:wait; }
      .hansora-auth-form .hansora-telegram-btn{
        position:relative;
        min-height:48px;
        overflow:hidden;
        border-color:rgba(94,207,255,.48);
        background:linear-gradient(135deg,#239ed9,#2aabee 58%,#66c8f5);
        color:#fff;
        box-shadow:0 14px 34px rgba(34,158,217,.25),inset 0 1px 0 rgba(255,255,255,.24);
      }
      .hansora-auth-form .hansora-telegram-btn::before{
        content:"";
        position:absolute;
        inset:0;
        background:linear-gradient(110deg,transparent 25%,rgba(255,255,255,.17) 48%,transparent 70%);
        transform:translateX(-120%);
        transition:transform .45s ease;
      }
      .hansora-auth-form .hansora-telegram-btn:hover::before{ transform:translateX(120%); }
      .hansora-auth-form .hansora-telegram-btn:hover{
        border-color:rgba(255,255,255,.42);
        background:linear-gradient(135deg,#1e96cf,#2aabee 58%,#7bd3f8);
      }
      .hansora-auth-form .hansora-telegram-btn svg{
        position:relative;
        z-index:1;
        width:22px;
        height:22px;
        flex:0 0 22px;
        filter:drop-shadow(0 3px 8px rgba(0,72,115,.25));
      }
      .hansora-auth-form .hansora-telegram-btn span{ position:relative; z-index:1; }
      .hansora-auth-form .hansora-telegram-btn[disabled]{ opacity:.68; cursor:wait; transform:none; }
      .hansora-course-modal{
        position:fixed;
        inset:0;
        z-index:2147483600;
        display:grid;
        place-items:center;
        padding:20px;
        background:rgba(3,5,14,.72);
        backdrop-filter:blur(12px);
        -webkit-backdrop-filter:blur(12px);
        opacity:0;
        visibility:hidden;
        transition:opacity .2s ease,visibility .2s ease;
      }
      .hansora-course-modal.is-open{ opacity:1; visibility:visible; }
      .hansora-course-dialog{
        position:relative;
        width:min(560px,100%);
        padding:32px;
        overflow:hidden;
        border:1px solid rgba(255,255,255,.14);
        border-radius:28px;
        background:
          radial-gradient(circle at 10% 0%,rgba(99,102,241,.25),transparent 42%),
          radial-gradient(circle at 95% 100%,rgba(56,189,248,.16),transparent 42%),
          #0a0d19;
        box-shadow:0 30px 100px rgba(0,0,0,.58),0 0 60px rgba(99,102,241,.13);
        color:#fff;
        transform:translateY(12px) scale(.98);
        transition:transform .22s ease;
        font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
      }
      .hansora-course-modal.is-open .hansora-course-dialog{ transform:translateY(0) scale(1); }
      .hansora-course-close{
        position:absolute;
        top:16px;
        right:16px;
        width:38px;
        height:38px;
        display:grid;
        place-items:center;
        padding:0;
        border:1px solid rgba(255,255,255,.14);
        border-radius:50%;
        background:rgba(255,255,255,.06);
        color:#fff;
        font-size:18px;
        cursor:pointer;
      }
      .hansora-course-close:hover{ background:rgba(255,255,255,.12); transform:rotate(4deg); }
      .hansora-course-eyebrow{
        margin:0 0 9px;
        color:#a5b4fc;
        font-size:12px;
        font-weight:800;
        letter-spacing:.14em;
        text-transform:uppercase;
      }
      .hansora-course-dialog h2{ margin:0; padding-right:38px; font-size:clamp(25px,4vw,34px); line-height:1.12; }
      .hansora-course-intro{ margin:10px 0 23px; color:rgba(255,255,255,.65); font-size:14px; line-height:1.55; }
      .hansora-course-options{ display:grid; gap:12px; }
      .hansora-course-option{
        display:grid;
        grid-template-columns:54px minmax(0,1fr) 28px;
        align-items:center;
        gap:15px;
        min-height:82px;
        padding:13px 16px;
        border:1px solid rgba(255,255,255,.11);
        border-radius:18px;
        background:rgba(255,255,255,.045);
        color:#fff;
        text-decoration:none;
        transition:transform .18s ease,border-color .18s ease,background .18s ease;
      }
      .hansora-course-option:hover{
        transform:translateY(-2px);
        border-color:rgba(129,140,248,.55);
        background:rgba(99,102,241,.12);
      }
      .hansora-course-flag{
        display:grid;
        place-items:center;
        width:54px;
        height:54px;
        border-radius:16px;
        background:rgba(255,255,255,.08);
        font-size:30px;
        box-shadow:inset 0 0 0 1px rgba(255,255,255,.07);
      }
      .hansora-course-copy strong{ display:block; margin-bottom:4px; font-size:17px; }
      .hansora-course-copy span{ display:block; color:rgba(255,255,255,.57); font-size:13px; line-height:1.35; }
      .hansora-course-arrow{ color:#a5b4fc; font-size:24px; transition:transform .18s ease; }
      .hansora-course-option:hover .hansora-course-arrow{ transform:translateX(3px); }
      .hansora-language-button{
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:18px;
      }
      .hansora-language-button .hansora-language-value{
        color:rgba(255,255,255,.58);
        font-size:.86em;
        font-weight:700;
      }
      .hansora-language-option{
        width:100%;
        font:inherit;
        text-align:left;
        cursor:pointer;
      }
      .hansora-language-option.is-current{
        border-color:rgba(129,140,248,.62);
        background:linear-gradient(135deg,rgba(99,102,241,.18),rgba(56,189,248,.09));
        box-shadow:inset 0 0 0 1px rgba(165,180,252,.08);
      }
      .hansora-language-current{
        display:inline-flex!important;
        width:max-content;
        margin-top:6px;
        padding:3px 8px;
        border:1px solid rgba(165,180,252,.26);
        border-radius:999px;
        background:rgba(99,102,241,.15);
        color:#c7d2fe!important;
        font-size:10px!important;
        font-weight:800;
        letter-spacing:.06em;
        text-transform:uppercase;
      }
      @media (max-width:560px){
        .hansora-course-modal{ padding:12px; }
        .hansora-course-dialog{ padding:26px 18px 20px; border-radius:23px; }
        .hansora-course-option{ grid-template-columns:48px minmax(0,1fr) 22px; gap:12px; padding:12px; }
        .hansora-course-flag{ width:48px; height:48px; border-radius:14px; font-size:27px; }
      }
      .hansora-brand-mobile{ display:none; }
      .nav-links .hansora-nav-trigger{ display:inline-flex; align-items:center; gap:8px; text-decoration:none; color:inherit; }
      .nav-links .hansora-nav-trend{ display:inline-flex; align-items:center; color:inherit; text-decoration:none; white-space:nowrap; }
      .nav-links .hansora-nav-trigger::after{ content:""; width:6px; height:6px; border-right:2px solid currentColor; border-bottom:2px solid currentColor; transform:rotate(45deg); opacity:.55; margin-top:-3px; transition:transform .18s ease, opacity .18s ease; }
      .nav-links .hansora-nav-item:hover .hansora-nav-trigger::after,
      .nav-links .hansora-nav-item:focus-within .hansora-nav-trigger::after{ transform:rotate(225deg); margin-top:3px; opacity:.9; }
      .hansora-mega-menu{
        position:absolute;
        top:calc(100% + 18px);
        left:50%;
        width:min(940px,calc(100vw - 32px));
        transform:translateX(-50%) translateY(8px);
        display:grid;
        grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);
        gap:18px;
        padding:18px;
        border:1px solid rgba(255,255,255,.10);
        border-radius:24px;
        background:linear-gradient(145deg,rgba(22,24,31,.98),rgba(10,12,18,.98));
        box-shadow:0 26px 80px rgba(0,0,0,.46), inset 0 1px 0 rgba(255,255,255,.08);
        backdrop-filter:blur(22px);
        opacity:0;
        visibility:hidden;
        pointer-events:none;
        transition:opacity .18s ease, transform .18s ease, visibility .18s ease;
        z-index:1000;
      }
      .hansora-mega-wide{
        width:min(700px,calc(100vw - 32px));
        grid-template-columns:1fr;
      }
      .hansora-mega-features{
        width:min(1120px,calc(100vw - 32px));
      }
      .hansora-mega-features .hansora-mega-grid{
        grid-template-columns:repeat(4,minmax(0,1fr));
      }
      .hansora-mega-video{
        width:min(940px,calc(100vw - 32px));
      }
      .hansora-mega-video .hansora-mega-grid{
        grid-template-columns:repeat(3,minmax(0,1fr));
      }
      .hansora-mega-image{
        left:calc(50% + 92px);
        width:min(940px,calc(100vw - 32px));
        max-height:calc(100dvh - 112px);
        overflow-y:auto;
      }
      .hansora-mega-image .hansora-mega-grid{
        grid-template-columns:repeat(3,minmax(0,1fr));
      }
      .nav-links .hansora-nav-item:has(> .hansora-mega-image)::before{
        content:"";
        position:absolute;
        top:100%;
        left:0;
        right:0;
        height:22px;
      }
      .hansora-mega-compact{
        width:min(560px,calc(100vw - 32px));
        grid-template-columns:1fr;
      }
      .hansora-mega-menu::before{ content:""; position:absolute; left:0; right:0; top:-22px; height:22px; }
      .nav-links .hansora-nav-item:hover .hansora-mega-menu,
      .nav-links .hansora-nav-item:focus-within .hansora-mega-menu{
        opacity:1;
        visibility:visible;
        pointer-events:auto;
        transform:translateX(-50%) translateY(0);
      }
      .hansora-mega-eyebrow{
        margin:0 0 10px;
        color:rgba(255,255,255,.48);
        font-size:11px;
        font-weight:850;
        letter-spacing:.12em;
        text-transform:uppercase;
      }
      .hansora-mega-grid{ display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
      .hansora-mega-item{
        display:flex;
        align-items:center;
        gap:12px;
        height:70px;
        min-width:0;
        padding:10px;
        border:1px solid rgba(255,255,255,.08);
        border-radius:16px;
        background:rgba(255,255,255,.035);
        color:#fff;
        text-decoration:none;
        transition:transform .16s ease, border-color .16s ease, background .16s ease;
      }
      .hansora-mega-item:hover,
      .hansora-mega-item:focus-visible{
        transform:translateY(-1px);
        border-color:rgba(125,211,252,.42);
        background:rgba(125,211,252,.08);
        outline:none;
      }
      .hansora-mega-icon{
        width:44px;
        height:44px;
        flex:0 0 44px;
        display:grid;
        place-items:center;
        border-radius:13px;
        color:#071018;
        font-size:13px;
        font-weight:950;
        box-shadow:inset 0 1px 0 rgba(255,255,255,.65), 0 12px 26px rgba(0,0,0,.22);
      }
      .hansora-mega-icon.blue{ background:linear-gradient(135deg,#dbeafe,#7dd3fc); }
      .hansora-mega-icon.violet{ background:linear-gradient(135deg,#fde68a,#a78bfa,#f472b6); }
      .hansora-mega-icon.lime{ background:linear-gradient(135deg,#ecfccb,#bef264); }
      .hansora-mega-icon.pink{ background:linear-gradient(135deg,#67e8f9,#c084fc,#f472b6); }
      .hansora-mega-icon.has-image{
        overflow:hidden;
        background:#0d1017;
        box-shadow:inset 0 0 0 1px rgba(255,255,255,.08), 0 12px 26px rgba(0,0,0,.22);
      }
      .hansora-mega-icon.has-image img{
        display:block;
        width:100%;
        height:100%;
        object-fit:cover;
      }
      .hansora-mega-copy{ display:block; min-width:0; overflow:hidden; }
      .hansora-mega-item strong{
        display:-webkit-box;
        color:rgba(255,255,255,.94);
        font-size:13px;
        line-height:1.12;
        font-weight:900;
        overflow:hidden;
        text-overflow:ellipsis;
        -webkit-line-clamp:2;
        -webkit-box-orient:vertical;
      }
      .hansora-mega-item em{
        display:-webkit-box;
        margin-top:4px;
        color:rgba(255,255,255,.48);
        font-size:11px;
        font-style:normal;
        line-height:1.18;
        overflow:hidden;
        text-overflow:ellipsis;
        -webkit-line-clamp:2;
        -webkit-box-orient:vertical;
      }
      @media (max-width:900px){
        .site-header .nav-links{ position:static; transform:none; }
        .hansora-mega-menu{ left:0; transform:translateX(-16px) translateY(8px); grid-template-columns:1fr; width:min(92vw,520px); max-height:72vh; overflow:auto; }
        .hansora-mega-image{ left:0; }
        .hansora-mega-image .hansora-mega-grid{ grid-template-columns:1fr; }
        .nav-links .hansora-nav-item:hover .hansora-mega-menu,
        .nav-links .hansora-nav-item:focus-within .hansora-mega-menu{ transform:translateX(-16px) translateY(0); }
      }
      .hansora-mobile-pricing{
        position:relative;
        min-width:76px;
        height:42px;
        display:inline-flex;
        align-items:flex-start;
        justify-content:center;
        padding:8px 12px 0;
        border:1px solid rgba(255,255,255,.10);
        border-radius:14px;
        background:linear-gradient(145deg,#181a21,#0f1117);
        box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 7px 16px rgba(0,0,0,.24);
        color:#fff;
        font-size:13px;
        font-weight:900;
        line-height:1;
        letter-spacing:.01em;
        text-decoration:none;
        white-space:nowrap;
      }
      .hansora-mobile-pricing > span{
        transform:translateY(2px);
      }
      .hansora-mobile-pricing-badge{
        position:absolute;
        left:50%;
        bottom:-8px;
        transform:translateX(-50%);
        min-width:64px;
        padding:3px 7px;
        border:1px solid rgba(255,255,255,.16);
        border-radius:999px;
        background:#ef233c;
        box-shadow:0 5px 13px rgba(239,35,60,.38);
        color:#fff;
        font-size:9px;
        font-weight:950;
        line-height:1;
        text-align:center;
        letter-spacing:.04em;
      }
      @media (max-width:720px){
        .site-header .shell.nav{
          min-height:58px !important;
          padding-left:7px !important;
          padding-right:7px !important;
          gap:5px !important;
        }
        .site-header .brand{
          min-width:0 !important;
          gap:5px !important;
          margin-right:auto !important;
        }
        .site-header .brand img{
          width:32px !important;
          height:32px !important;
          flex:0 0 32px !important;
        }
        .site-header .brand span{
          font-size:16px !important;
          letter-spacing:.01em !important;
          white-space:nowrap !important;
        }
        .hansora-brand-full{ display:none; }
        .hansora-brand-mobile{ display:inline; }
        .site-header .nav-actions{
          gap:5px !important;
          margin-left:0 !important;
        }
        .site-header .credits-pill{
          min-height:32px !important;
          padding:0 7px !important;
          border-radius:12px !important;
          font-size:12px !important;
          white-space:nowrap !important;
        }
        .site-header .avatar-button{
          width:32px !important;
          height:32px !important;
          min-width:32px !important;
          flex:0 0 32px !important;
        }
        .site-header .avatar-button img{
          width:100% !important;
          height:100% !important;
        }
        .hansora-mobile-pricing{
          position:relative;
          min-width:62px;
          height:34px;
          display:inline-flex;
          align-items:flex-start;
          justify-content:center;
          padding:6px 8px 0;
          font-size:11px;
        }
        .hansora-mobile-pricing-badge{
          min-width:53px;
          padding:3px 6px;
          font-size:8px;
        }
      }
      @media (max-width:390px){
        .site-header .brand img{ width:29px !important; height:29px !important; flex-basis:29px !important; }
        .site-header .brand span{ font-size:14px !important; }
        .site-header .credits-pill{ padding:0 6px !important; font-size:11px !important; }
        .hansora-mobile-pricing{ min-width:58px; padding-left:6px; padding-right:6px; }
      }
      html.hansora-telegram-webview,
      html.hansora-telegram-webview body{
        min-height:var(--hansora-tg-vh,100dvh);
        height:auto;
        overflow-x:hidden;
      }
      html.hansora-telegram-webview body{
        margin-top:0 !important;
        padding-top:0 !important;
      }
      html.hansora-pricing-popup,
      html.hansora-pricing-popup body{
        min-height:100%;
        overflow:auto;
        background:#070912;
      }
      html.hansora-pricing-popup body{
        padding-top:0 !important;
      }
      html.hansora-pricing-popup #sharedHeader,
      html.hansora-pricing-popup .site-header,
      html.hansora-pricing-popup .hs-bottom-nav,
      html.hansora-pricing-popup .bottom-nav,
      html.hansora-pricing-popup footer{
        display:none !important;
      }
      html.hansora-telegram-webview #sharedHeader{
        margin-top:0 !important;
        padding-top:0 !important;
        transform:none !important;
      }
      html.hansora-telegram-webview .site-header{
        top:0 !important;
        margin-top:0 !important;
        padding-top:0 !important;
        transform:none !important;
      }
      html.hansora-telegram-webview main{
        min-height:auto;
      }
      @media (max-width:900px){
        html.hansora-telegram-webview .site-header .shell.nav{
          min-height:64px;
        }
      }
      @media (max-width:560px){ .hansora-mega-grid{ grid-template-columns:1fr; } }
      .site-header .credits-pill.is-empty{
        cursor:pointer;
        gap:6px;
        background:#dc2626 !important;
        color:#fff !important;
        border:1px solid #f87171 !important;
        font-weight:800;
        box-shadow:0 0 16px rgba(220,38,38,.55);
        animation:hansoraCreditsPulse 2.4s ease-in-out infinite;
      }
      .site-header .credits-pill.is-empty:hover,
      .site-header .credits-pill.is-empty:focus-visible{ background:#b91c1c !important; outline:none; }
      .site-header .credits-pill .credits-pill-cta{ white-space:nowrap; }
      @keyframes hansoraCreditsPulse{ 0%,100%{ box-shadow:0 0 10px rgba(220,38,38,.45); } 50%{ box-shadow:0 0 22px rgba(239,68,68,.85); } }
      @media (prefers-reduced-motion:reduce){ .site-header .credits-pill.is-empty{ animation:none; } }
      @media (max-width:520px){ .site-header .credits-pill.is-empty .credits-pill-balance{ display:none; } }
      @media (max-width:430px){ html.hansora-credits-empty .site-header .hansora-mobile-pricing{ display:none !important; } }
      html.hansora-offer-is-open #hansoraAnalyticsConsent,
      html.hansora-offer-is-open .hsa-launcher,
      html.hansora-offer-is-open .hsa-panel{ display:none !important; }
      .hansora-ooc-bar{
        position:sticky;
        top:0;
        z-index:60;
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:14px;
        padding:14px 70px 14px 18px;
        background:linear-gradient(90deg,#7f1d1d,#4c1d95);
        border-bottom:1px solid rgba(255,255,255,.18);
        color:#fff;
        font-family:Inter,system-ui,sans-serif;
        box-shadow:0 10px 30px rgba(0,0,0,.45);
      }
      .hansora-ooc-copy{ display:flex; flex-direction:column; gap:3px; min-width:0; }
      .hansora-ooc-copy strong{ font-size:18px; line-height:1.2; }
      .hansora-ooc-copy span{ font-size:13px; opacity:.85; }
      .hansora-ooc-buy{
        flex:0 0 auto;
        border:0;
        border-radius:14px;
        padding:12px 18px;
        background:linear-gradient(90deg,#a855f7,#38bdf8);
        color:#fff;
        font:800 15px Inter,system-ui,sans-serif;
        cursor:pointer;
        box-shadow:0 8px 24px rgba(168,85,247,.45);
      }
      .hansora-ooc-buy:disabled{ opacity:.7; cursor:wait; }
      .hansora-ooc-flash{ outline:3px solid #facc15 !important; outline-offset:4px; transition:outline-color .3s; }
      @media (max-width:640px){
        .hansora-ooc-bar{ flex-direction:column; align-items:stretch; padding:14px 60px 14px 14px; }
        .hansora-ooc-copy strong{ font-size:17px; }
        .hansora-ooc-buy{ width:100%; padding:14px 16px; font-size:16px; }
      }
      html.hansora-pricing-popup #hansoraAnalyticsConsent,
      html.hansora-pricing-popup .hsa-launcher{ display:none !important; }
      .hansora-offer-modal{
        position:fixed;
        inset:0;
        z-index:2147483000;
        display:flex;
        align-items:center;
        justify-content:center;
        padding:18px;
        background:rgba(3,6,18,.72);
        backdrop-filter:blur(12px);
        -webkit-backdrop-filter:blur(12px);
        opacity:0;
        pointer-events:none;
        transition:opacity .22s ease;
      }
      .hansora-offer-modal.is-open{
        opacity:1;
        pointer-events:auto;
      }
      .hansora-offer-panel{
        position:relative;
        width:min(1120px,100%);
        height:min(760px,calc(100dvh - 36px));
        border:1px solid rgba(255,255,255,.16);
        border-radius:28px;
        overflow:hidden;
        background:#070912;
        box-shadow:0 34px 110px rgba(0,0,0,.58);
        transform:translateY(24px) scale(.98);
        transition:transform .24s ease;
      }
      .hansora-offer-modal.is-open .hansora-offer-panel{
        transform:translateY(0) scale(1);
      }
      .hansora-offer-modal.is-closing{
        opacity:0;
      }
      .hansora-offer-modal.is-closing .hansora-offer-panel{
        transform:translateY(110vh) scale(.98);
      }
      .hansora-offer-frame{
        width:100%;
        height:100%;
        border:0;
        display:block;
        background:#070912;
      }
      .hansora-offer-close{
        position:absolute;
        top:14px;
        right:14px;
        z-index:3;
        width:42px;
        height:42px;
        border-radius:999px;
        border:1px solid rgba(255,255,255,.30);
        background:rgba(7,9,18,.88);
        color:#fff;
        font-size:27px;
        line-height:0;
        font-weight:800;
        box-shadow:0 10px 28px rgba(0,0,0,.42), inset 0 1px 0 rgba(255,255,255,.12);
        backdrop-filter:blur(12px);
        -webkit-backdrop-filter:blur(12px);
        outline:none;
        display:flex;
        align-items:center;
        justify-content:center;
        padding:0;
        text-align:center;
        cursor:pointer;
        transition:background .16s ease, border-color .16s ease, transform .16s ease, opacity .16s ease;
      }
      .hansora-offer-close:hover{
        background:rgba(124,58,237,.92);
        border-color:rgba(255,255,255,.58);
        color:#fff;
        opacity:1;
        transform:scale(1.06);
      }
      .hansora-offer-close:focus,
      .hansora-offer-close:focus-visible{ outline:none; box-shadow:none; }
      @media (max-width:720px){
        .hansora-offer-modal{ padding:10px; }
        .hansora-offer-panel{
          height:calc(100dvh - 20px);
          border-radius:22px;
        }
        .hansora-offer-close{
          top:10px;
          right:10px;
          width:40px;
          height:40px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function injectHeader() {
    const mount = document.getElementById('sharedHeader');
    if (!mount || mount.dataset.hansoraHeaderMounted === '1') return;
    mount.dataset.hansoraHeaderMounted = '1';
    document.documentElement.lang = LANGUAGE_META[CURRENT_LANGUAGE].htmlLang;
    const cachedLoggedIn = readCache('loggedIn') === '1';
    const cachedCredits = readCache('credits', '0');
    const cachedAvatar = readCache('avatar', 'https://ui-avatars.com/api/?name=H&background=6366f1&color=fff');
    const currentLanguage = LANGUAGE_META[CURRENT_LANGUAGE];
    const languageOptions = ['en', 'ru', 'hy'].map(function (languageCode) {
      const language = LANGUAGE_META[languageCode];
      const descriptions = {
        en: 'Website in English',
        hy: 'Կայքը հայերեն',
        ru: 'Сайт на русском'
      };
      const isCurrent = languageCode === CURRENT_LANGUAGE;
      return `
        <button class="hansora-course-option hansora-language-option${isCurrent ? ' is-current' : ''}" type="button" data-language-code="${languageCode}">
          <span class="hansora-course-flag" aria-hidden="true">${language.flag}</span>
          <span class="hansora-course-copy"><strong>${language.name}</strong><span>${descriptions[languageCode]}</span>${isCurrent ? `<span class="hansora-language-current">${copy('current')}</span>` : ''}</span>
          <span class="hansora-course-arrow" aria-hidden="true">›</span>
        </button>`;
    }).join('');
    mount.innerHTML = `
      <header class="site-header${cachedLoggedIn ? '' : ' auth-checking'}" id="siteHeader">
        <div class="shell nav">
          <a class="brand" href="${siteHref('/')}" aria-label="${copy('home')}">
            <img src="${LOGO_URL}" alt="">
            <span><span class="hansora-brand-full">HANSORA AI</span><span class="hansora-brand-mobile">HANSORA</span></span>
          </a>
          <nav class="nav-links" aria-label="${copy('primaryNav')}">
            ${renderNavMenu(copy('image'), '/search-models.html', {
              label: copy('imageMenu'),
              className: 'hansora-mega-wide hansora-mega-image',
              sections: [
                { title: copy('imageSection'), items: [...IMAGE_MENU_MODELS, ...IMAGE_MENU_TOOLS] },
              ]
            })}
            ${renderNavMenu(copy('video'), videoLandingHref(cachedCredits), {
              label: copy('videoMenu'),
              className: 'hansora-mega-wide hansora-mega-video',
              videoLanding: true,
              sections: [
                { title: copy('videoMenu'), items: VIDEO_MENU_ITEMS },
              ]
            })}
            ${renderNavMenu(copy('features'), '/models.html', {
              label: copy('featureMenu'),
              className: 'hansora-mega-wide hansora-mega-features',
              sections: [
                { title: copy('imageTools'), items: [...IMAGE_MENU_TOOLS, PROMPT_BUILDER_TOOL] },
                { title: copy('videoAudioTools'), items: FEATURE_MENU_ITEMS },
              ]
            })}
            ${renderNavMenu(copy('audio'), '/audio.html', {
              label: copy('audioTools'),
              className: 'hansora-mega-compact',
              sections: [
                { title: copy('audioTools'), items: AUDIO_MENU_ITEMS },
              ]
            })}
            <a class="hansora-nav-trend hansora-nav-henshin" href="${siteHref('/henshin.html')}">Henshin<span class="hansora-top-badge">Top</span></a>
            <a class="hansora-nav-trend hansora-nav-trendlink" href="${siteHref('/examples.html')}">${copy('trend')}</a>
            <a class="hansora-nav-trend" href="${siteHref('/mcp-setup.html')}" title="${copy('chatgptPluginFull')}">${copy('chatgptPlugin')}</a>
          </nav>
          <div class="nav-actions">
            <a class="hansora-automation-btn" href="${withAffiliateRef('/automation.html')}" title="${copy('automation')}"><span class="hansora-automation-text">${copy('automation')}</span></a>
            <button class="hansora-feedback-button" type="button" data-hansora-feedback aria-label="${FEEDBACK_LABEL[CURRENT_LANGUAGE]}" title="${FEEDBACK_LABEL[CURRENT_LANGUAGE]}" aria-haspopup="dialog"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8H5l-3 3V11.5a9 9 0 0 1 18 0Z"/><path d="M7 10h8M7 14h5"/></svg></button>
            <a class="hansora-mobile-pricing" href="${siteHref('/pricing.html')}" aria-label="${copy('pricingAria')}">
              <span>${copy('pricing')}</span>
              <strong class="hansora-mobile-pricing-badge">${copy('discount')}</strong>
            </a>
            <button class="btn btn-ghost" type="button" id="btnLoginSignup" style="display:${cachedLoggedIn ? 'none' : 'inline-flex'}">${copy('login')}</button>
            <span class="credits-pill" id="navCredits" style="display:${cachedLoggedIn ? 'inline-flex' : 'none'}">${formatCredits(cachedCredits)}</span>
            <button class="avatar-button" type="button" id="navAvatar" aria-label="${copy('openAccount')}" style="display:${cachedLoggedIn ? 'inline-flex' : 'none'}">
              <img id="navAvatarImg" alt="" src="${cachedAvatar}">
            </button>
            <a class="btn btn-primary" href="${siteHref('/search-models.html')}" id="btnGetStarted">${copy('startCreating')}</a>
          </div>
        </div>
        <div class="user-menu" id="navMenu">
          <a href="${siteHref('/profile.html')}">${copy('profile')}</a>
          <a href="${siteHref('/usage.html')}">${copy('history')}</a>
          <a href="${siteHref('/pricing.html')}">${copy('credits')}</a>
          <button class="hansora-ai-course-button" type="button" id="btnAiCourse">${copy('aiCourse')}</button>
          <button class="hansora-ai-course-button hansora-language-button" type="button" id="btnLanguage"><strong>${copy('language')}</strong><span class="hansora-language-value">${currentLanguage.flag} ${currentLanguage.name} ›</span></button>
          <button type="button" id="btnLogout">${copy('logout')}</button>
        </div>
      </header>
      <div class="hansora-course-modal" id="aiCourseModal" aria-hidden="true">
        <section class="hansora-course-dialog" role="dialog" aria-modal="true" aria-labelledby="aiCourseTitle">
          <button class="hansora-course-close" id="aiCourseClose" type="button" aria-label="${copy('closeCourse')}">✕</button>
          <p class="hansora-course-eyebrow">${copy('courseEyebrow')}</p>
          <h2 id="aiCourseTitle">${copy('courseTitle')}</h2>
          <p class="hansora-course-intro">${copy('courseIntro')}</p>
          <div class="hansora-course-options">
            <a class="hansora-course-option" href="/course_arm" data-ai-course-path="/course_arm">
              <span class="hansora-course-flag" aria-hidden="true">🇦🇲</span>
              <span class="hansora-course-copy"><strong>Հայերեն լեզվով դասեր</strong><span>AI դասընթաց՝ հայերեն բացատրություններով</span></span>
              <span class="hansora-course-arrow" aria-hidden="true">›</span>
            </a>
            <a class="hansora-course-option" href="/course_ru" data-ai-course-path="/course_ru">
              <span class="hansora-course-flag" aria-hidden="true">🇷🇺</span>
              <span class="hansora-course-copy"><strong>Курс на русском языке</strong><span>Уроки по AI с объяснениями на русском</span></span>
              <span class="hansora-course-arrow" aria-hidden="true">›</span>
            </a>
          </div>
        </section>
      </div>
      <div class="hansora-course-modal hansora-language-modal" id="languageModal" aria-hidden="true">
        <section class="hansora-course-dialog" role="dialog" aria-modal="true" aria-labelledby="languageModalTitle">
          <button class="hansora-course-close" id="languageClose" type="button" aria-label="${copy('closeLanguage')}">✕</button>
          <p class="hansora-course-eyebrow">${copy('languageEyebrow')}</p>
          <h2 id="languageModalTitle">${copy('languageTitle')}</h2>
          <p class="hansora-course-intro">${copy('languageIntro')}</p>
          <div class="hansora-course-options">${languageOptions}</div>
        </section>
      </div>`;

    // Center the chooser against the viewport, not a transformed header parent.
    const courseModal = mount.querySelector('#aiCourseModal');
    if (courseModal && document.body) document.body.appendChild(courseModal);
    const languageModal = mount.querySelector('#languageModal');
    if (languageModal && document.body) document.body.appendChild(languageModal);
  }

  function injectAuthModal() {
    if (document.getElementById('authModal')) return;
    document.body.insertAdjacentHTML('beforeend', `
      <div class="hansora-auth-modal" id="authModal" aria-hidden="true">
        <div class="hansora-auth-card" id="authCard" role="dialog" aria-modal="true" aria-labelledby="authTitle">
          <div class="hansora-auth-head">
            <h3 id="authTitle">${copy('logIn')}</h3>
            <button class="btn hansora-auth-close" id="authClose" type="button" aria-label="${copy('closeLanguage')}">✕</button>
          </div>
          <form class="hansora-auth-form" id="authForm">
            <div class="hansora-auth-view" id="authChooserView">
              <div class="hansora-oauth-stack">
                <button class="btn hansora-google-btn" id="btnGoogleLogin" type="button">
                  <img alt="G" src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg">
                  <span>${copy('google')}</span>
                </button>
                <button class="btn hansora-apple-btn" id="btnAppleLogin" type="button">
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16.37 12.62c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-3-.79-1.54.02-2.96.9-3.76 2.28-1.6 2.78-.41 6.9 1.15 9.16.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.23-.02 2.01-1.12 2.76-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.4-.92-2.38-3.69ZM14.1 5.86c.63-.77 1.06-1.83.94-2.89-.91.04-2.01.61-2.66 1.37-.58.67-1.1 1.76-.96 2.8 1.01.08 2.05-.52 2.68-1.28Z"/></svg>
                  <span>Continue with Apple</span>
                </button>
              </div>
              <div class="hansora-auth-divider"><span>${copy('orEmail')}</span></div>
              <button class="btn hansora-email-btn" id="btnEmailAuth" type="button">
                <span class="hansora-email-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M3.75 6.75A2.75 2.75 0 0 1 6.5 4h11a2.75 2.75 0 0 1 2.75 2.75v10.5A2.75 2.75 0 0 1 17.5 20h-11a2.75 2.75 0 0 1-2.75-2.75V6.75Z" stroke="currentColor" stroke-width="1.8"/><path d="m5 6.5 7 5.25 7-5.25" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
                <span>${copy('emailPassword')}</span>
              </button>
              <p class="hansora-auth-helper">${copy('secureAuth')}</p>
            </div>
            <div class="hansora-auth-view" id="authEmailView" hidden>
              <div class="hansora-auth-fields">
                <input id="authEmail" placeholder="${copy('email')}" type="email" autocomplete="email" required>
                <div class="hansora-password-field">
                  <input id="authPass" placeholder="${copy('password')}" type="password" autocomplete="current-password" required>
                  <button class="hansora-password-toggle" type="button" data-password-target="authPass" aria-label="${copy('showPassword')}" title="${copy('showPassword')}"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.7" stroke="currentColor" stroke-width="1.7"/></svg></button>
                </div>
                <div class="hansora-password-field" id="authPassRepeatWrap" hidden>
                  <input id="authPassRepeat" placeholder="${copy('repeatPassword')}" type="password" autocomplete="new-password">
                  <button class="hansora-password-toggle" type="button" data-password-target="authPassRepeat" aria-label="${copy('showPassword')}" title="${copy('showPassword')}"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.7" stroke="currentColor" stroke-width="1.7"/></svg></button>
                </div>
              </div>
              <div class="hansora-auth-primary">
                <button class="btn btn-brand" id="btnDoEmailAuth" type="submit">${copy('logIn')}</button>
              </div>
              <div class="hansora-auth-secondary">
                <button class="hansora-auth-link" id="btnForgotPassword" type="button">${copy('forgotPassword')}</button>
                <button class="hansora-auth-link" id="btnAuthSwitch" type="button">${copy('needAccount')}</button>
                <button class="hansora-auth-link" id="btnAuthBack" type="button">← ${copy('backToOptions')}</button>
              </div>
            </div>
            <div class="hansora-auth-view hansora-verify-panel" id="authVerifyView" hidden>
              <div class="hansora-verify-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M3.75 6.75A2.75 2.75 0 0 1 6.5 4h11a2.75 2.75 0 0 1 2.75 2.75v10.5A2.75 2.75 0 0 1 17.5 20h-11a2.75 2.75 0 0 1-2.75-2.75V6.75Z" stroke="currentColor" stroke-width="1.8"/><path d="m5 6.5 7 5.25 7-5.25" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
              <p class="hansora-verify-copy">${copy('verificationSent')}<strong class="hansora-verify-email" id="authVerifyEmail"></strong></p>
              <div class="hansora-auth-fields">
                <input id="authOtp" placeholder="${copy('verificationCode')}" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8">
              </div>
              <div class="hansora-auth-primary">
                <button class="btn btn-brand" id="btnVerifyEmail" type="submit">${copy('verifyCode')}</button>
              </div>
              <div class="hansora-auth-secondary">
                <button class="hansora-auth-link" id="btnResendCode" type="button">${copy('resendCode')}</button>
                <button class="hansora-auth-link" id="btnVerifyBack" type="button">← ${copy('signUp')}</button>
              </div>
            </div>
            <div class="hansora-auth-view" id="authForgotView" hidden>
              <p class="hansora-recovery-copy">${copy('recoveryEmailInstructions')}</p>
              <div class="hansora-auth-fields">
                <input id="authRecoveryEmail" placeholder="${copy('email')}" type="email" autocomplete="email">
              </div>
              <div class="hansora-auth-primary">
                <button class="btn btn-brand" id="btnSendRecoveryEmail" type="submit">${copy('sendRecoveryEmail')}</button>
              </div>
              <div class="hansora-auth-secondary">
                <button class="hansora-auth-link" id="btnForgotBack" type="button">← ${copy('backToLogin')}</button>
              </div>
            </div>
            <div class="hansora-auth-view" id="authRecoveryView" hidden>
              <p class="hansora-recovery-copy">${copy('recoveryInstructions')}</p>
              <div class="hansora-auth-fields">
                <div class="hansora-password-field">
                  <input id="authRecoveryPass" placeholder="${copy('newPassword')}" type="password" autocomplete="new-password">
                  <button class="hansora-password-toggle" type="button" data-password-target="authRecoveryPass" aria-label="${copy('showPassword')}" title="${copy('showPassword')}"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.7" stroke="currentColor" stroke-width="1.7"/></svg></button>
                </div>
                <div class="hansora-password-field">
                  <input id="authRecoveryPassRepeat" placeholder="${copy('repeatNewPassword')}" type="password" autocomplete="new-password">
                  <button class="hansora-password-toggle" type="button" data-password-target="authRecoveryPassRepeat" aria-label="${copy('showPassword')}" title="${copy('showPassword')}"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.7" stroke="currentColor" stroke-width="1.7"/></svg></button>
                </div>
              </div>
              <div class="hansora-auth-primary">
                <button class="btn btn-brand" id="btnCompletePasswordRecovery" type="submit">${copy('updatePassword')}</button>
              </div>
            </div>
            <p class="hansora-auth-msg" id="authMsg"></p>
          </form>
        </div>
      </div>`);
  }

  function el(id) { return document.getElementById(id); }

  function setCreditsDisplay(value) {
    const n = Number(value || 0);
    currentCredits = n;
    writeCache('credits', n);
    const navCredits = el('navCredits');
    if (navCredits) {
      navCredits.dataset.internalCredits = String(n);
      renderCreditsPill(navCredits, n);
    }
    updateVideoLandingLink();
  }

  // At 0 credits the balance in the header turns into a red "Get credits" button that opens the pricing popup.
  function isOutOfCredits(value) {
    return toDisplayCredits(value) < 1;
  }

  function renderCreditsPill(pill, value) {
    document.documentElement.classList.toggle('hansora-credits-empty', isOutOfCredits(value));
    if (!isOutOfCredits(value)) {
      pill.classList.remove('is-empty');
      pill.removeAttribute('role');
      pill.removeAttribute('tabindex');
      pill.removeAttribute('aria-label');
      pill.textContent = formatCredits(value);
      return;
    }
    pill.classList.add('is-empty');
    pill.setAttribute('role', 'button');
    pill.setAttribute('tabindex', '0');
    pill.setAttribute('aria-label', copy('getCreditsAria'));
    pill.innerHTML = `<span class="credits-pill-balance">${formatCredits(value)}</span><span class="credits-pill-cta">${copy('getCredits')}</span>`;
  }

  function bindCreditsPill() {
    const pill = el('navCredits');
    if (!pill || pill.dataset.getCreditsBound === '1') return;
    pill.dataset.getCreditsBound = '1';
    // Show the cached balance in its final form right away (the session check updates it a moment later).
    if (readCache('loggedIn') === '1') renderCreditsPill(pill, Number(readCache('credits', '0')));
    const open = function (event) {
      if (!pill.classList.contains('is-empty')) return;
      if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      recordRegisteredClickEvent('out_of_credits_header_clicked', { elementType: 'button', elementId: 'navCredits', label: 'red Get credits button in the header' });
      showOutOfCreditsPopup('header_button');
    };
    pill.addEventListener('click', open);
    pill.addEventListener('keydown', open);
  }

  function authProfileForUser(user) {
    const userMetadata = user && user.user_metadata ? user.user_metadata : {};
    const identities = user && Array.isArray(user.identities) ? user.identities : [];
    const telegramIdentity = identities.find(function (identity) {
      const identityData = identity && identity.identity_data ? identity.identity_data : {};
      return identity && (
        identity.provider === 'custom:telegram' ||
        identity.provider === 'telegram' ||
        identityData.iss === 'https://oauth.telegram.org'
      );
    }) || null;
    const identityData = telegramIdentity && telegramIdentity.identity_data
      ? telegramIdentity.identity_data
      : {};
    const metadata = Object.assign({}, identityData, userMetadata);
    const appProvider = user && user.app_metadata ? String(user.app_metadata.provider || '') : '';
    const isTelegram = Boolean(
      telegramIdentity ||
      appProvider === 'custom:telegram' ||
      appProvider === 'telegram' ||
      metadata.iss === 'https://oauth.telegram.org'
    );
    const telegramUserId = isTelegram
      ? String(metadata.sub || metadata.telegram_user_id || metadata.id || (telegramIdentity && telegramIdentity.id) || '')
      : '';
    const telegramUsername = isTelegram
      ? String(metadata.preferred_username || metadata.username || '').replace(/^@/, '').slice(0, 64)
      : '';
    const displayName = String(
      metadata.full_name ||
      metadata.name ||
      [metadata.first_name, metadata.last_name].filter(Boolean).join(' ') ||
      telegramUsername ||
      (user && user.email) ||
      'Hansora User'
    ).trim().slice(0, 160);
    const avatarUrl = String(
      metadata.avatar_url ||
      metadata.picture ||
      metadata.photo_url ||
      metadata.avatar ||
      ''
    ).slice(0, 1000);
    return {
      isTelegram: isTelegram,
      authProvider: isTelegram ? 'telegram' : (appProvider || 'google'),
      email: isTelegram
        ? (telegramUserId || null)
        : (user && user.email ? user.email : null),
      telegramUserId: telegramUserId || null,
      telegramUsername: telegramUsername || null,
      displayName: displayName || null,
      avatarUrl: avatarUrl || null
    };
  }

  function avatarUrlFor(user) {
    const authProfile = authProfileForUser(user);
    const fallbackName = authProfile.displayName || authProfile.telegramUsername || authProfile.email || 'Hansora';
    return authProfile.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(fallbackName.slice(0, 1).toUpperCase())}&background=6366f1&color=fff`;
  }

  function showLoggedInUI(profile, user) {
    authUiRevision += 1;
    currentUser = user || null;
    promoteAiCourseOriginForAuthenticatedUser();
    removeAnalyticsConsentBanner();
    const header = el('siteHeader');
    const loginBtn = el('btnLoginSignup');
    const navCredits = el('navCredits');
    const navAvatar = el('navAvatar');
    const navAvatarImg = el('navAvatarImg');
    if (header) header.classList.remove('auth-checking');
    if (loginBtn) loginBtn.style.display = 'none';
    if (navCredits) navCredits.style.display = 'inline-flex';
    if (navAvatar) navAvatar.style.display = 'inline-flex';
    if (navAvatarImg && user) {
      navAvatarImg.src = avatarUrlFor(user);
      writeCache('avatar', navAvatarImg.src);
    }
    writeCache('loggedIn', '1');
    setCreditsDisplay(profile && profile.credits != null ? profile.credits : 0);
  }

  function showLoggedOutUI(options) {
    const force = Boolean(options && options.force);
    // A slow/stale session read must never overwrite UI that a newer
    // authenticated callback has already rendered. Only an explicit
    // SIGNED_OUT event is allowed to force this transition.
    if (!force && currentUser && currentUser.id) return false;
    authUiRevision += 1;
    currentUser = null;
    currentCredits = 0;
    analyticsAuthCache = null;
    window.__hansoraAnalyticsAuth = null;
    clearSubscriptionState();
    const header = el('siteHeader');
    const loginBtn = el('btnLoginSignup');
    const navCredits = el('navCredits');
    const navAvatar = el('navAvatar');
    const navMenu = el('navMenu');
    if (header) header.classList.remove('auth-checking');
    if (loginBtn) loginBtn.style.display = 'inline-flex';
    if (navCredits) navCredits.style.display = 'none';
    document.documentElement.classList.remove('hansora-credits-empty');
    if (navAvatar) navAvatar.style.display = 'none';
    if (navMenu) navMenu.classList.remove('is-open');
    clearCache();
    updateVideoLandingLink();
    injectAnalyticsConsentBanner();
    redirectLoggedOutHome();
    return true;
  }

  let authMode = 'chooser';
  let emailAuthOpenedFromChooser = false;
  let authChooserIntent = 'login';
  let pendingVerificationEmail = '';

  function savePendingEmailVerification(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!validEmailAddress(normalizedEmail)) return false;
    try {
      localStorage.setItem(EMAIL_VERIFICATION_PENDING_KEY, JSON.stringify({
        email: normalizedEmail,
        createdAt: Date.now()
      }));
      return true;
    } catch (_) {
      return false;
    }
  }

  function readPendingEmailVerification() {
    try {
      const saved = JSON.parse(localStorage.getItem(EMAIL_VERIFICATION_PENDING_KEY) || 'null');
      const email = String(saved && saved.email || '').trim().toLowerCase();
      const createdAt = Number(saved && saved.createdAt);
      if (!validEmailAddress(email) || !Number.isFinite(createdAt) || Date.now() - createdAt > EMAIL_VERIFICATION_MAX_AGE_MS) {
        localStorage.removeItem(EMAIL_VERIFICATION_PENDING_KEY);
        return null;
      }
      return { email: email, createdAt: createdAt };
    } catch (_) {
      try { localStorage.removeItem(EMAIL_VERIFICATION_PENDING_KEY); } catch (_) {}
      return null;
    }
  }

  function clearPendingEmailVerification() {
    try { localStorage.removeItem(EMAIL_VERIFICATION_PENDING_KEY); } catch (_) {}
  }

  function setAuthMessage(message, tone) {
    const msg = el('authMsg');
    if (!msg) return;
    msg.textContent = String(message || '');
    msg.classList.remove('is-error', 'is-success', 'is-info');
    if (message) msg.classList.add(tone === 'success' ? 'is-success' : tone === 'info' ? 'is-info' : 'is-error');
  }

  function clearAuthMessage() {
    setAuthMessage('', 'error');
  }

  function passwordRecoveryReturnUrl() {
    const url = new URL('/profile.html', location.origin);
    url.searchParams.set('password_recovery', '1');
    return url.href;
  }

  function rememberPasswordRecoveryRequest(email) {
    try {
      localStorage.setItem(PASSWORD_RECOVERY_PENDING_KEY, JSON.stringify({
        email: String(email || '').trim().toLowerCase(),
        requestedAt: Date.now(),
        requestedWhileAuthenticated: Boolean(currentUser && currentUser.id)
      }));
    } catch (_) {}
  }

  function readPasswordRecoveryRequest() {
    try {
      const saved = JSON.parse(localStorage.getItem(PASSWORD_RECOVERY_PENDING_KEY) || 'null');
      const requestedAt = Number(saved && saved.requestedAt);
      if (!Number.isFinite(requestedAt) || Date.now() - requestedAt > PASSWORD_RECOVERY_MAX_AGE_MS) {
        localStorage.removeItem(PASSWORD_RECOVERY_PENDING_KEY);
        return null;
      }
      return saved;
    } catch (_) {
      try { localStorage.removeItem(PASSWORD_RECOVERY_PENDING_KEY); } catch (_) {}
      return null;
    }
  }

  function clearPasswordRecoveryRequest() {
    try { localStorage.removeItem(PASSWORD_RECOVERY_PENDING_KEY); } catch (_) {}
  }

  function isPasswordRecoveryReturn() {
    if (window.__HANSORA_PASSWORD_RECOVERY_RETURN__ === true) return true;
    const snapshot = window.__HANSORA_AUTH_CALLBACK_SNAPSHOT__ || {};
    const parameterSets = [
      new URLSearchParams(location.search || ''),
      new URLSearchParams(String(location.hash || '').replace(/^#/, '')),
      new URLSearchParams(AUTH_CALLBACK_SEARCH_SNAPSHOT),
      new URLSearchParams(String(AUTH_CALLBACK_HASH_SNAPSHOT).replace(/^#/, '')),
      new URLSearchParams(snapshot.search || ''),
      new URLSearchParams(String(snapshot.hash || '').replace(/^#/, ''))
    ];
    const explicitRecovery = parameterSets.some(function (params) {
      return params.get('password_recovery') === '1' || params.get('type') === 'recovery';
    });
    if (explicitRecovery) return true;
    if (!readPasswordRecoveryRequest()) return false;
    return parameterSets.some(function (params) {
      return params.has('code') || params.has('token_hash') || params.has('access_token');
    });
  }

  function clearPasswordRecoveryReturn() {
    try {
      const url = new URL(location.href);
      url.searchParams.delete('password_recovery');
      url.searchParams.delete('type');
      const hash = new URLSearchParams(String(url.hash || '').replace(/^#/, ''));
      ['type', 'access_token', 'refresh_token', 'expires_at', 'expires_in', 'token_type'].forEach(function (key) {
        hash.delete(key);
      });
      url.hash = hash.toString() ? `#${hash.toString()}` : '';
      history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
    } catch (_) {}
    clearPasswordRecoveryRequest();
    window.__HANSORA_PASSWORD_RECOVERY_RETURN__ = false;
  }

  function resetPasswordVisibility(scope) {
    const root = scope || document;
    root.querySelectorAll('[data-password-target]').forEach(function (button) {
      const input = el(button.getAttribute('data-password-target'));
      if (input) input.type = 'password';
      button.classList.remove('is-visible');
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', copy('showPassword'));
      button.setAttribute('title', copy('showPassword'));
    });
  }

  function togglePasswordVisibility(button) {
    const input = el(button && button.getAttribute('data-password-target'));
    if (!input) return;
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    button.classList.toggle('is-visible', reveal);
    button.setAttribute('aria-pressed', reveal ? 'true' : 'false');
    button.setAttribute('aria-label', copy(reveal ? 'hidePassword' : 'showPassword'));
    button.setAttribute('title', copy(reveal ? 'hidePassword' : 'showPassword'));
    input.focus({ preventScroll: true });
  }

  function setAuthMode(mode) {
    if (mode === 'signup' || mode === 'email-login' || mode === 'verify' || mode === 'forgot-password' || mode === 'recovery') authMode = mode;
    else authMode = 'chooser';
    const title = el('authTitle');
    const chooserView = el('authChooserView');
    const emailView = el('authEmailView');
    const verifyView = el('authVerifyView');
    const forgotView = el('authForgotView');
    const recoveryView = el('authRecoveryView');
    const emailIn = el('authEmail');
    const passIn = el('authPass');
    const repeatIn = el('authPassRepeat');
    const repeatWrap = el('authPassRepeatWrap');
    const otpIn = el('authOtp');
    const recoveryEmail = el('authRecoveryEmail');
    const recoveryPass = el('authRecoveryPass');
    const recoveryPassRepeat = el('authRecoveryPassRepeat');
    const submit = el('btnDoEmailAuth');
    const switchButton = el('btnAuthSwitch');
    const backButton = el('btnAuthBack');
    const forgotButton = el('btnForgotPassword');
    const verifyEmail = el('authVerifyEmail');
    const isSignup = authMode === 'signup';
    if (title) {
      title.textContent = authMode === 'signup'
        ? copy('createAccount')
        : authMode === 'verify' ? copy('verifyTitle')
          : authMode === 'forgot-password' ? copy('recoveryEmailTitle')
          : authMode === 'recovery' ? copy('resetPasswordTitle') : copy('logIn');
    }
    if (chooserView) chooserView.hidden = authMode !== 'chooser';
    if (emailView) emailView.hidden = authMode !== 'email-login' && authMode !== 'signup';
    if (verifyView) verifyView.hidden = authMode !== 'verify';
    if (forgotView) forgotView.hidden = authMode !== 'forgot-password';
    if (recoveryView) recoveryView.hidden = authMode !== 'recovery';
    if (emailIn) emailIn.disabled = authMode !== 'email-login' && authMode !== 'signup';
    if (passIn) passIn.disabled = authMode !== 'email-login' && authMode !== 'signup';
    if (repeatIn) {
      repeatIn.required = isSignup;
      repeatIn.disabled = !isSignup;
      if (!isSignup) repeatIn.value = '';
    }
    if (repeatWrap) repeatWrap.hidden = !isSignup;
    if (otpIn) {
      otpIn.disabled = authMode !== 'verify';
      otpIn.required = authMode === 'verify';
    }
    if (recoveryEmail) {
      recoveryEmail.disabled = authMode !== 'forgot-password';
      recoveryEmail.required = authMode === 'forgot-password';
    }
    if (recoveryPass) {
      recoveryPass.disabled = authMode !== 'recovery';
      recoveryPass.required = authMode === 'recovery';
    }
    if (recoveryPassRepeat) {
      recoveryPassRepeat.disabled = authMode !== 'recovery';
      recoveryPassRepeat.required = authMode === 'recovery';
    }
    if (passIn) passIn.autocomplete = isSignup ? 'new-password' : 'current-password';
    if (submit) submit.textContent = isSignup ? copy('createAccountButton') : copy('logIn');
    if (switchButton) switchButton.textContent = isSignup ? copy('haveAccount') : copy('needAccount');
    if (forgotButton) forgotButton.hidden = authMode !== 'email-login';
    if (backButton) {
      const socialDirectForm = isSocialAuthWebView() && !emailAuthOpenedFromChooser;
      backButton.hidden = authMode === 'verify' || socialDirectForm;
    }
    if (verifyEmail) verifyEmail.textContent = pendingVerificationEmail;
    clearAuthMessage();
  }

  // Someone connecting Hansora to ChatGPT (or Claude) who is not signed in yet: the login window says why, covers
  // the home page completely and has no close button, so they do not end up on the website instead of connecting.
  function showMcpConnectMode() {
    if (!getPendingMcpAuthReturn()) return;
    document.documentElement.classList.add('hansora-mcp-connect');
    if (authMode === 'chooser') {
      const title = el('authTitle');
      if (title) title.textContent = 'Sign in to connect Hansora';
    }
    const card = el('authCard');
    if (card && !el('authMcpNote')) {
      const note = document.createElement('p');
      note.id = 'authMcpNote';
      note.className = 'hansora-auth-mcp-note';
      note.textContent = 'Free credits included for new accounts. After signing in you go straight back to connect Hansora to your AI assistant.';
      const head = card.querySelector('.hansora-auth-head');
      if (head) head.insertAdjacentElement('afterend', note);
    }
  }

  function openPasswordRecovery() {
    window.__HANSORA_PASSWORD_RECOVERY_RETURN__ = true;
    pendingVerificationEmail = '';
    setAuthMode('recovery');
    const modal = el('authModal');
    if (modal) {
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
    }
    setTimeout(function () { focusAuthField('authRecoveryPass'); }, 0);
  }

  function openAuth(mode) {
    // App: logging in happens on the app's own login screen (app/login.html), then returns to this page.
    {
      const params = new URLSearchParams(location.search);
      let back = params.get('returnTo') || '';
      if (!back) { params.delete('login'); const query = params.toString(); back = location.pathname + (query ? `?${query}` : '') + location.hash; }
      const target = new URLSearchParams({ returnTo: back });
      if (mode === 'signup') target.set('mode', 'signup');
      location.href = `/app/login.html?${target}`;
      return;
    }
    rememberCourseAuthReturn(location.pathname);
    rememberPricingAuthReturn();
    const savedVerification = readPendingEmailVerification();
    const requestedSignup = mode === 'signup';
    emailAuthOpenedFromChooser = false;
    authChooserIntent = requestedSignup ? 'signup' : 'login';
    if (savedVerification) {
      pendingVerificationEmail = savedVerification.email;
      setAuthMode('verify');
    } else if (isSocialAuthWebView()) {
      pendingVerificationEmail = '';
      setAuthMode('signup');
    } else {
      pendingVerificationEmail = '';
      setAuthMode('chooser');
    }
    const modal = el('authModal');
    clearAuthMessage();
    if (modal) {
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
    }
    showMcpConnectMode();
    setTimeout(function () {
      const focusTarget = authMode === 'signup' || authMode === 'email-login'
        ? el('authEmail')
        : authMode === 'verify' ? el('authOtp') : el('btnGoogleLogin');
      if (focusTarget) focusTarget.focus({ preventScroll: true });
    }, 0);
  }

  function closeAuth() {
    const modal = el('authModal');
    const passIn = el('authPass');
    const repeatIn = el('authPassRepeat');
    const recoveryPass = el('authRecoveryPass');
    const recoveryPassRepeat = el('authRecoveryPassRepeat');
    const recoveryEmail = el('authRecoveryEmail');
    const otpIn = el('authOtp');
    clearAuthMessage();
    if (passIn) passIn.value = '';
    if (repeatIn) repeatIn.value = '';
    if (recoveryPass) recoveryPass.value = '';
    if (recoveryPassRepeat) recoveryPassRepeat.value = '';
    if (recoveryEmail) recoveryEmail.value = '';
    if (otpIn) otpIn.value = '';
    if (modal) {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
    }
    emailAuthOpenedFromChooser = false;
    authChooserIntent = 'login';
    resetPasswordVisibility(modal || document);
    setAuthMode('chooser');
  }

  function rememberTelegramOAuthStart() {
    try {
      localStorage.setItem(TELEGRAM_OAUTH_STARTED_KEY, String(Date.now()));
    } catch (_) {}
  }

  function clearTelegramOAuthStart() {
    try {
      localStorage.removeItem(TELEGRAM_OAUTH_STARTED_KEY);
    } catch (_) {}
  }

  function telegramOAuthWasStarted() {
    try {
      const startedAt = Number(localStorage.getItem(TELEGRAM_OAUTH_STARTED_KEY) || 0);
      if (!Number.isFinite(startedAt) || startedAt <= 0) return false;
      if (Date.now() - startedAt > 30 * 60 * 1000) {
        localStorage.removeItem(TELEGRAM_OAUTH_STARTED_KEY);
        return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function telegramOAuthReturnError() {
    if (!telegramOAuthWasStarted()) return '';
    try {
      const query = new URLSearchParams(location.search || '');
      const hash = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
      return String(
        query.get('error_description') || query.get('error') ||
        hash.get('error_description') || hash.get('error') || ''
      ).replace(/\+/g, ' ').trim();
    } catch (_) {
      return '';
    }
  }

  function cleanOAuthErrorFromUrl() {
    try {
      const url = new URL(location.href);
      ['error', 'error_code', 'error_description'].forEach(function (key) {
        url.searchParams.delete(key);
      });
      const hash = new URLSearchParams(String(url.hash || '').replace(/^#/, ''));
      ['error', 'error_code', 'error_description'].forEach(function (key) {
        hash.delete(key);
      });
      url.hash = hash.toString() ? `#${hash.toString()}` : '';
      history.replaceState(history.state, document.title, `${url.pathname}${url.search}${url.hash}`);
    } catch (_) {}
  }

  function showTelegramOAuthFailure(detail) {
    clearTelegramOAuthStart();
    cleanOAuthErrorFromUrl();
    const button = el('btnTelegramLogin');
    if (button) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
    openAuth('login');
    const msg = el('authMsg');
    if (msg) {
      const safeDetail = String(detail || '').slice(0, 240);
      msg.textContent = safeDetail
        ? `${copy('telegramFailure')}: ${safeDetail}`
        : copy('telegramCancelled');
    }
  }

  function getOrCreateProfile(user) {
    if (!sb || !user) throw new Error(copy('notLoggedIn'));
    const userId = user.id;
    if (!userId) return Promise.reject(new Error(copy('notLoggedIn')));
    const pendingResolution = profileResolutionPromises.get(userId);
    if (pendingResolution) return pendingResolution;

    const resolution = getOrCreateProfileOnce(user).finally(function () {
      if (profileResolutionPromises.get(userId) === resolution) {
        profileResolutionPromises.delete(userId);
      }
    });
    profileResolutionPromises.set(userId, resolution);
    return resolution;
  }

  async function readProfileForAuth(userId) {
    return sb
      .from('profiles')
      .select('user_id,email,credits,monthly_credits,payg_credits,language')
      .eq('user_id', userId)
      .maybeSingle();
  }

  async function getOrCreateProfileOnce(user) {
    const authProfile = authProfileForUser(user);
    const initialRead = await readProfileForAuth(user.id);
    if (initialRead.error) throw initialRead.error;
    let data = initialRead.data;
    if (!data) {
      const profileInsert = {
        user_id: user.id,
        email: authProfile.email,
        credits: 3,
        monthly_credits: 0,
        payg_credits: 3
      };
      if (authProfile.isTelegram) {
        Object.assign(profileInsert, {
          auth_provider: 'telegram',
          telegram_user_id: authProfile.telegramUserId,
          telegram_username: authProfile.telegramUsername,
          display_name: authProfile.displayName,
          avatar_url: authProfile.avatarUrl
        });
      }
      const ins = await sb.from('profiles').insert(profileInsert).select('user_id,email,credits,language').single();
      if (!ins.error) {
        try {
          localStorage.removeItem(offerDismissedKey(user));
          localStorage.removeItem(offerPendingKey(user));
        } catch (_) {}
        return { ...ins.data, __hansoraNewSignup: true };
      }

      const duplicateInsert = String(ins.error.code || '') === '23505'
        || /duplicate key|profiles_pkey/i.test(String(ins.error.message || ''));
      if (!duplicateInsert) throw ins.error;

      const existingRead = await readProfileForAuth(user.id);
      if (existingRead.error) throw existingRead.error;
      if (!existingRead.data) throw ins.error;
      data = existingRead.data;
    }
    if (authProfile.isTelegram) {
      const telegramProfileUpdate = {
        email: authProfile.email,
        auth_provider: 'telegram',
        telegram_user_id: authProfile.telegramUserId,
        telegram_username: authProfile.telegramUsername,
        display_name: authProfile.displayName,
        avatar_url: authProfile.avatarUrl
      };
      const updateResult = await sb.from('profiles').update(telegramProfileUpdate).eq('user_id', user.id);
      if (updateResult.error) console.warn('Telegram profile metadata update failed', updateResult.error);
    }
    const credits = Number(data.credits || 0);
    const monthlyCredits = Number(data.monthly_credits || 0);
    const paygCredits = Number(data.payg_credits || 0);
    const missingBucketCredits = Number((credits - monthlyCredits - paygCredits).toFixed(2));
    if (missingBucketCredits > 0) {
      const repairedPaygCredits = Number((paygCredits + missingBucketCredits).toFixed(2));
      const repair = await sb
        .from('profiles')
        .update({ payg_credits: repairedPaygCredits })
        .eq('user_id', user.id);
      // Credit columns can only be changed by the server (supabase/37): a blocked repair must never stop the login.
      if (repair.error) console.warn('Hansora credit bucket repair skipped', repair.error);
      else data.payg_credits = repairedPaygCredits;
    }
    const profileCreatedAt = await getProfileCreatedAt(user.id);
    return profileCreatedAt ? { ...data, __hansoraProfileCreatedAt: profileCreatedAt } : data;
  }

  async function getProfileCreatedAt(userId) {
    if (!sb || !userId) return '';
    try {
      const { data, error } = await sb
        .from('profiles')
        .select('updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) return '';
      return data && data.updated_at ? String(data.updated_at) : '';
    } catch (_) {
      return '';
    }
  }

  async function getUserId() {
    if (!sb) return null;
    const { data } = await sb.auth.getUser();
    return data && data.user ? data.user.id : null;
  }

  function normalizeSubscriptionValue(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[_\s]+/g, '-')
      .replace(/[^a-z0-9.-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function normalizeQuality(value) {
    const text = normalizeSubscriptionValue(value);
    if (text === '1-k') return '1k';
    if (text === '2-k') return '2k';
    return text.replace('-', '');
  }

  function normalizeResolution(value) {
    const text = normalizeSubscriptionValue(value);
    if (!text) return '';
    const match = text.match(/(720|1080|2160|4k)/);
    if (!match) return text;
    return match[1] === '4k' ? '4k' : `${match[1]}p`;
  }

  function normalizeDuration(value) {
    if (value == null || value === '') return null;
    if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
    const match = String(value).match(/(\d+(?:\.\d+)?)/);
    return match ? Math.round(Number(match[1])) : null;
  }

  function ruleIsConstrained(rule) {
    return Boolean(
      (rule.qualities && rule.qualities.length) ||
      (rule.resolutions && rule.resolutions.length) ||
      (rule.durations && rule.durations.length)
    );
  }

  function ruleDisplayName(rule) {
    const parts = [rule.label || rule.key];
    if (rule.qualities && rule.qualities.length) parts.push(rule.qualities.join('-').toUpperCase());
    if (rule.resolutions && rule.resolutions.length) parts.push(rule.resolutions.join('-'));
    if (rule.durations && rule.durations.length) parts.push(`${rule.durations.join('-')}s`);
    return parts.join(' ');
  }

  function fallbackRulesFromLabels(labels) {
    return (Array.isArray(labels) ? labels : []).map(function (label) {
      const text = String(label || '').trim();
      return {
        key: normalizeSubscriptionValue(text),
        label: text,
        type: '',
        models: [text]
      };
    }).filter(function (rule) { return rule.key; });
  }

  function subscriptionRulesFor(planId, labels) {
    return SUBSCRIPTION_PLAN_RULES[planId] || fallbackRulesFromLabels(labels);
  }

  function buildSubscriptionState(row) {
    const now = Date.now();
    const endMs = row && row.current_period_end ? Date.parse(row.current_period_end) : 0;
    const active = Boolean(
      row &&
      row.status === 'active' &&
      Number.isFinite(endMs) &&
      endMs > now
    );
    if (!active) {
      return {
        active: false,
        status: row && row.status ? row.status : 'inactive',
        planId: row && row.plan_id ? row.plan_id : null,
        currentPeriodEnd: row && row.current_period_end ? row.current_period_end : null,
        cancelAtPeriodEnd: Boolean(row && row.cancel_at_period_end),
        unlimitedModels: [],
        unlimitedModelKeys: [],
        rules: []
      };
    }
    const rules = subscriptionRulesFor(row.plan_id, row.unlimited_models);
    return {
      active: true,
      status: row.status,
      planId: row.plan_id,
      currentPeriodEnd: row.current_period_end || null,
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
      unlimitedModels: rules.map(ruleDisplayName),
      unlimitedModelKeys: rules.map(function (rule) { return rule.key; }),
      rules: rules.map(function (rule) {
        return {
          key: rule.key,
          label: rule.label,
          type: rule.type || '',
          qualities: rule.qualities || [],
          resolutions: rule.resolutions || [],
          durations: rule.durations || []
        };
      })
    };
  }

  function publishSubscriptionState(state) {
    currentSubscription = state || buildSubscriptionState(null);
    window.HANSORA_SUBSCRIPTION = currentSubscription;
    window.HANSORA_UNLIMITED_MODELS = currentSubscription.unlimitedModelKeys || [];
    window.dispatchEvent(new CustomEvent('hansora:subscription-updated', { detail: currentSubscription }));
    return currentSubscription;
  }

  function clearSubscriptionState() {
    subscriptionLoadedAt = 0;
    subscriptionUserId = null;
    subscriptionPromise = null;
    publishSubscriptionState(buildSubscriptionState(null));
  }

  function requestFromModelInput(input, options) {
    const source = input && typeof input === 'object' ? input : { model: input };
    const extra = options && typeof options === 'object' ? options : {};
    const model = source.model || source.modelId || source.selectedModel || source.id || source.label || source.name || '';
    const quality = source.quality || source.size || source.outputQuality || source.resolution || extra.quality || extra.size || '';
    const resolution = source.resolution || source.quality || source.size || extra.resolution || '';
    const duration = source.duration || source.seconds || source.durationSeconds || source.length || extra.duration || extra.seconds || extra.durationSeconds || null;
    return {
      raw: input,
      model: normalizeSubscriptionValue(model),
      quality: normalizeQuality(quality),
      resolution: normalizeResolution(resolution),
      duration: normalizeDuration(duration)
    };
  }

  function ruleMatchesRequest(rule, request) {
    const aliases = (rule.models || []).map(normalizeSubscriptionValue);
    const rawKey = normalizeSubscriptionValue(request.raw);
    if (typeof request.raw === 'string') {
      const exactCandidates = [rule.key, ruleDisplayName(rule)].map(normalizeSubscriptionValue);
      if (!ruleIsConstrained(rule)) {
        exactCandidates.push(rule.label, ...(rule.models || []));
      }
      if (exactCandidates.map(normalizeSubscriptionValue).includes(rawKey)) return true;
    }
    if (!request.model || !aliases.includes(request.model)) return false;
    if (rule.qualities && rule.qualities.length && !rule.qualities.map(normalizeQuality).includes(request.quality)) return false;
    if (rule.resolutions && rule.resolutions.length && !rule.resolutions.map(normalizeResolution).includes(request.resolution)) return false;
    if (rule.durations && rule.durations.length && !rule.durations.includes(request.duration)) return false;
    return true;
  }

  function isUnlimitedModel(input, options) {
    const state = currentSubscription;
    if (!state || !state.active) return false;
    const rules = subscriptionRulesFor(state.planId, state.unlimitedModels);
    const request = requestFromModelInput(input, options);
    return rules.some(function (rule) { return ruleMatchesRequest(rule, request); });
  }

  async function loadSubscriptionForUser(user, options) {
    if (!sb || !user || !user.id) {
      clearSubscriptionState();
      return currentSubscription;
    }
    const force = Boolean(options && options.force);
    const now = Date.now();
    if (!force && subscriptionUserId === user.id && currentSubscription && now - subscriptionLoadedAt < SUBSCRIPTION_CACHE_MS) {
      return currentSubscription;
    }
    if (!force && subscriptionUserId === user.id && subscriptionPromise) return subscriptionPromise;
    subscriptionUserId = user.id;
    subscriptionPromise = (async function () {
      const { data, error } = await sb
        .from('user_subscriptions')
        .select('status,plan_id,unlimited_models,current_period_end,cancel_at_period_end,updated_at')
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) throw error;
      subscriptionLoadedAt = Date.now();
      return publishSubscriptionState(buildSubscriptionState(data));
    })();
    try {
      return await subscriptionPromise;
    } catch (error) {
      console.warn('Hansora subscription read failed', error);
      return publishSubscriptionState(buildSubscriptionState(null));
    } finally {
      subscriptionPromise = null;
    }
  }

  async function refreshCredits() {
    if (!sb) return currentCredits;
    const { data } = await sb.auth.getUser();
    const user = data && data.user ? data.user : null;
    if (!user) {
      if (currentUser && currentUser.id) {
        console.warn('Hansora credits refresh returned no user; preserving the authenticated UI until Supabase confirms SIGNED_OUT.');
        return currentCredits;
      }
      showLoggedOutUI();
      return 0;
    }
    const { data: prof, error } = await sb
      .from('profiles')
      .select('credits')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    const next = prof && prof.credits != null ? prof.credits : 0;
    setCreditsDisplay(next);
    return next;
  }

  async function setCredits(value) {
    const uid = await getUserId();
    if (!uid) throw new Error(copy('notLoggedIn'));
    const { error } = await sb
      .from('profiles')
      .update({ credits: value })
      .eq('user_id', uid);
    if (error) throw error;
    setCreditsDisplay(value);
    return value;
  }

  async function addCredits(delta) {
    const current = await refreshCredits();
    const next = Number(current || 0) + Number(delta || 0);
    await setCredits(next);
    return next;
  }

  async function useCredits(cost) {
    const current = await refreshCredits();
    const amount = Number(cost || 0);
    if (Number(current || 0) < amount) throw new Error(copy('notEnoughCredits'));
    const next = Number(current || 0) - amount;
    await setCredits(next);
    return next;
  }

  function startCreditsPolling(durationMs = 180000, intervalMs = 2000) {
    if (window.__creditsPoll) clearInterval(window.__creditsPoll);
    const started = Date.now();
    window.__creditsPoll = setInterval(async function () {
      try { await refreshCredits(); } catch (error) { console.warn('credits poll read failed', error); }
      if (Date.now() - started > durationMs) clearInterval(window.__creditsPoll);
    }, intervalMs);
  }

  function inOfferPopupFrame() {
    try {
      return window.self !== window.top || new URLSearchParams(location.search || '').get('offer_popup') === '1';
    } catch (_) {
      return false;
    }
  }

  function applyOfferPopupPageMode() {
    try {
      if (new URLSearchParams(location.search || '').get('offer_popup') !== '1') return false;
      document.documentElement.classList.add('hansora-pricing-popup');
      if (document.body) document.body.classList.add('hansora-pricing-popup');
      return true;
    } catch (_) {
      return false;
    }
  }

  // Inside the out-of-credits popup (the pricing page with ?offer_popup=1&reason=no_credits): a bar at the very top
  // says why it opened and has one button. It buys the $4.99 starter when this visitor can still get it, and
  // otherwise scrolls to the credit packs. Every Buy click inside the popup is recorded.
  function addOutOfCreditsBar() {
    let params;
    try { params = new URLSearchParams(location.search || ''); } catch (_) { return; }
    if (params.get('offer_popup') !== '1' || !document.body) return;
    const noCredits = params.get('reason') === 'no_credits';
    document.addEventListener('click', function (event) {
      const button = event.target && event.target.closest && event.target.closest('.buy-credits, .buy-subscription, .plan-buy, [data-cgo-buy], .cgo-starter-link, .hansora-ooc-buy');
      if (!button) return;
      recordRegisteredClickEvent(noCredits ? 'out_of_credits_popup_buy_clicked' : 'pricing_popup_buy_clicked', {
        elementType: 'button', elementId: 'hansoraSignupOffer',
        label: String(button.getAttribute('data-credits') || button.getAttribute('data-plan-id') || button.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120)
      });
    }, true);
    if (!noCredits || document.getElementById('hansoraOutOfCreditsBar')) return;

    const bar = document.createElement('section');
    bar.id = 'hansoraOutOfCreditsBar';
    bar.className = 'hansora-ooc-bar';
    bar.setAttribute('role', 'status');
    bar.innerHTML = `
      <div class="hansora-ooc-copy">
        <strong>⚡ ${copy('outOfCreditsTitle')}</strong>
        <span>${copy('outOfCreditsText')}</span>
      </div>
      <button type="button" class="hansora-ooc-buy">${copy('seePacks')}</button>`;
    document.body.insertBefore(bar, document.body.firstChild);
    const buy = bar.querySelector('.hansora-ooc-buy');

    const starter = function () {
      const offer = window.HansoraWelcomeOffer;
      return offer && typeof offer.starterInfo === 'function' ? offer.starterInfo() : null;
    };
    const showStarter = function () {
      const info = starter();
      if (!info) return false;
      buy.textContent = copy('starterCta').replace('{credits}', info.credits).replace('{price}', info.price);
      buy.dataset.mode = 'starter';
      return true;
    };
    // The welcome offer loads on its own a moment later; switch the button to $4.99 as soon as it is known.
    let tries = 0;
    const poll = setInterval(function () {
      tries += 1;
      if (showStarter() || tries > 20) clearInterval(poll);
    }, 400);

    buy.addEventListener('click', function () {
      const offer = window.HansoraWelcomeOffer;
      if (buy.dataset.mode === 'starter' && starter() && offer && typeof offer.buyStarter === 'function') {
        offer.buyStarter(buy);
        return;
      }
      const pack = document.querySelector('.buy-credits[data-credits]');
      const card = pack && (pack.closest('.rounded-2xl, .plan-cell') || pack);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.add('hansora-ooc-flash');
        setTimeout(function () { card.classList.remove('hansora-ooc-flash'); }, 1800);
      }
    });
  }

  function offerPendingKey(user) {
    return user && user.id ? `${SIGNUP_OFFER_PENDING_PREFIX}${user.id}` : '';
  }

  function offerDismissedKey(user) {
    return user && user.id ? `${SIGNUP_OFFER_DISMISSED_PREFIX}${user.id}` : '';
  }

  function isSignupOfferDismissed(user) {
    const key = offerDismissedKey(user);
    if (!key) return true;
    try {
      return localStorage.getItem(key) === '1';
    } catch (_) {
      return false;
    }
  }

  function isRecentTimestamp(raw, windowMs) {
    if (!raw) return false;
    const createdAt = Date.parse(raw);
    if (!Number.isFinite(createdAt)) return false;
    return Date.now() - createdAt >= 0 && Date.now() - createdAt <= windowMs;
  }

  function isRecentlyCreatedUser(user) {
    return isRecentTimestamp(user && (user.created_at || user.createdAt), 30 * 60 * 1000);
  }

  function rememberSignupOfferOAuthStart() {
    try {
      localStorage.setItem(SIGNUP_OFFER_OAUTH_STARTED_KEY, String(Date.now()));
    } catch (_) {}
  }

  function consumeRecentSignupOfferOAuthStart() {
    try {
      const startedAt = Number(localStorage.getItem(SIGNUP_OFFER_OAUTH_STARTED_KEY) || 0);
      if (!Number.isFinite(startedAt) || startedAt <= 0) return false;
      localStorage.removeItem(SIGNUP_OFFER_OAUTH_STARTED_KEY);
      return Date.now() - startedAt >= 0 && Date.now() - startedAt <= 30 * 60 * 1000;
    } catch (_) {
      return false;
    }
  }

  function handleSignupOffer(user, profile) {
    if (profile && profile.__hansoraNewSignup) {
      scheduleSignupOffer(user, true);
      return;
    }
    if (profile && isRecentTimestamp(profile.__hansoraProfileCreatedAt, 30 * 60 * 1000)) {
      scheduleSignupOffer(user, false);
      return;
    }
    if (isRecentlyCreatedUser(user)) {
      scheduleSignupOffer(user, false);
      return;
    }
    if (consumeRecentSignupOfferOAuthStart()) {
      scheduleSignupOffer(user, false);
      return;
    }
    resumeSignupOffer(user);
  }

  let lastOutOfCreditsPopupAt = 0;
  function showOutOfCreditsPopup(source) {
    // Several signals can fire for one failed run (the tool's own call and its error text): open it once.
    if (Date.now() - lastOutOfCreditsPopupAt < 4000) return;
    lastOutOfCreditsPopupAt = Date.now();
    const user = currentUser || { id: 'pricing-offer' };
    showSignupOffer(user, true, 'no_credits', source);
  }

  // Tools that only print "Not enough credits" (in any of the three languages) open the same popup, so nobody is
  // left at a dead end. Only text that appears after the page loaded counts, and only for signed-in visitors.
  const OUT_OF_CREDITS_TEXT = /not enough credits|insufficient credits|недостаточно кредитов|не хватает кредитов|բավարար կրեդիտներ չկան|կրեդիտները բավարար չեն/i;
  function watchOutOfCreditsMessages() {
    if (inOfferPopupFrame() || !document.body || !window.MutationObserver) return;
    if (/\/(?:automation[^/]*|pricing[^/]*|video-upscale-pricing[^/]*)$/i.test(location.pathname)) return;
    let lastSeen = 0;
    const check = function (node) {
      if (!currentUser || !node) return;
      const host = node.nodeType === 3 ? node.parentElement : node;
      if (!host || host.closest('script,style,noscript,#hansoraSignupOffer,#siteHeader,.site-header')) return;
      const text = node.nodeType === 3 ? node.nodeValue : node.textContent;
      if (!text || text.length > 600 || !OUT_OF_CREDITS_TEXT.test(text)) return;
      if (Date.now() - lastSeen < 60000) return;
      lastSeen = Date.now();
      showOutOfCreditsPopup('tool_message');
    };
    new MutationObserver(function (mutations) {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') check(mutation.target);
        else mutation.addedNodes.forEach(check);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function closeSignupOffer(user) {
    const modal = document.getElementById('hansoraSignupOffer');
    if (!modal) return;
    if (user && user.id) {
      try {
        localStorage.setItem(offerDismissedKey(user), '1');
        localStorage.removeItem(offerPendingKey(user));
      } catch (_) {}
    }
    modal.classList.add('is-closing');
    modal.classList.remove('is-open');
    document.documentElement.classList.remove('hansora-offer-is-open');
    setTimeout(function () {
      if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    }, 280);
  }

  // reason: 'no_credits' when the visitor ran out of credits (the popup then opens with an "out of credits" bar and a
  // direct $4.99 button); empty for the after-signup offer.
  function showSignupOffer(user, force, reason, source) {
    if (!user || !user.id || inOfferPopupFrame() || isCourseLandingPath()) return;
    if (!force && isSignupOfferDismissed(user)) return;
    if (document.getElementById('hansoraSignupOffer')) return;
    const noCredits = reason === 'no_credits';
    const frameUrl = siteHref(SIGNUP_OFFER_URL) + (noCredits ? '&reason=no_credits' : '');

    const modal = document.createElement('div');
    modal.id = 'hansoraSignupOffer';
    modal.className = 'hansora-offer-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', copy('creatorOffer'));
    modal.innerHTML = `
      <div class="hansora-offer-panel">
        <iframe class="hansora-offer-frame" src="${frameUrl}" title="${copy('pricingOffer')}"></iframe>
        <button class="hansora-offer-close" type="button" aria-label="${copy('closeOffer')}">×</button>
      </div>`;
    document.body.appendChild(modal);
    // The cookie notice and the chat bubble sit above everything; hide them while the popup is open.
    document.documentElement.classList.add('hansora-offer-is-open');
    recordRegisteredClickEvent(noCredits ? 'out_of_credits_popup_shown' : 'pricing_popup_shown', {
      elementType: 'offer', elementId: 'hansoraSignupOffer', label: noCredits ? `out-of-credits popup opened from ${source || 'tool'}` : 'pricing popup opened'
    });

    const close = modal.querySelector('.hansora-offer-close');
    if (close) close.addEventListener('click', function () { closeSignupOffer(user); });
    modal.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeSignupOffer(user);
    });
    requestAnimationFrame(function () {
      modal.classList.add('is-open');
      if (close) close.focus({ preventScroll: true });
    });
  }

  function scheduleSignupOffer(user, forceNew) {
    if (!user || !user.id || inOfferPopupFrame()) return;
    if (forceNew) {
      try {
        localStorage.removeItem(offerDismissedKey(user));
        localStorage.removeItem(offerPendingKey(user));
      } catch (_) {}
    }
    if (isSignupOfferDismissed(user)) return;
    const key = offerPendingKey(user);
    if (!key) return;

    let deadline = 0;
    try {
      deadline = Number(localStorage.getItem(key) || 0);
      if (forceNew || !Number.isFinite(deadline) || deadline <= 0) {
        deadline = Date.now() + SIGNUP_OFFER_DELAY_MS;
        localStorage.setItem(key, String(deadline));
      }
    } catch (_) {
      deadline = Date.now() + SIGNUP_OFFER_DELAY_MS;
    }

    const wait = Math.max(0, deadline - Date.now());
    if (signupOfferTimer) clearTimeout(signupOfferTimer);
    signupOfferTimer = setTimeout(function () {
      showSignupOffer(user);
    }, wait);
  }

  function resumeSignupOffer(user) {
    if (!user || !user.id || inOfferPopupFrame() || isSignupOfferDismissed(user)) return;
    try {
      const deadline = Number(localStorage.getItem(offerPendingKey(user)) || 0);
      if (Number.isFinite(deadline) && deadline > 0) scheduleSignupOffer(user, false);
    } catch (_) {}
  }

  function readableEmailAuthError(error, fallbackKey) {
    const message = String(error && error.message ? error.message : error || '').trim();
    if (/email not confirmed/i.test(message)) return copy('emailNotConfirmed');
    if (/invalid.*(?:otp|token|code)|(?:otp|token|code).*(?:expired|invalid)/i.test(message)) return copy('verificationFailed');
    if (/invalid login credentials|invalid email or password/i.test(message)) return copy('invalidCredentials');
    if (/already (?:been )?registered|already exists|user.*registered/i.test(message)) return copy('emailMayExist');
    return message || copy(fallbackKey || 'loginFailed');
  }

  function signupResultMayBeExistingAccount(result) {
    const user = result && result.data && result.data.user;
    return Boolean(user && Array.isArray(user.identities) && user.identities.length === 0);
  }

  function validEmailAddress(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
  }

  function focusAuthField(id) {
    setTimeout(function () {
      const input = el(id);
      if (input) input.focus({ preventScroll: true });
    }, 0);
  }

  function bindEvents() {
    const navAvatar = el('navAvatar');
    const navMenu = el('navMenu');
    const btnLoginSignup = el('btnLoginSignup');
    const btnGetStarted = el('btnGetStarted');
    const btnAiCourse = el('btnAiCourse');
    const aiCourseModal = el('aiCourseModal');
    const aiCourseClose = el('aiCourseClose');
    const btnLanguage = el('btnLanguage');
    const languageModal = el('languageModal');
    const languageClose = el('languageClose');
    const btnLogout = el('btnLogout');
    const authClose = el('authClose');
    const authForm = el('authForm');
    const btnEmailAuth = el('btnEmailAuth');
    const doEmailAuth = el('btnDoEmailAuth');
    const btnAuthSwitch = el('btnAuthSwitch');
    const btnAuthBack = el('btnAuthBack');
    const btnForgotPassword = el('btnForgotPassword');
    const btnSendRecoveryEmail = el('btnSendRecoveryEmail');
    const btnForgotBack = el('btnForgotBack');
    const btnCompletePasswordRecovery = el('btnCompletePasswordRecovery');
    const btnVerifyEmail = el('btnVerifyEmail');
    const btnResendCode = el('btnResendCode');
    const btnVerifyBack = el('btnVerifyBack');
    const btnGoogleLogin = el('btnGoogleLogin');
    const btnTelegramLogin = el('btnTelegramLogin');
    const modal = el('authModal');

    document.querySelectorAll('[data-hansora-model]').forEach(function (link) {
      link.addEventListener('click', function () {
        try {
          localStorage.setItem('hansora.search.selectedModel', link.getAttribute('data-hansora-model') || '');
        } catch (_) {}
      });
    });

    if (navAvatar && navMenu) {
      function positionNavMenu() {
        if (!navMenu.classList.contains('is-open')) return;
        if (!window.matchMedia || !window.matchMedia('(min-width: 721px)').matches) {
          navMenu.style.removeProperty('position');
          navMenu.style.removeProperty('top');
          navMenu.style.removeProperty('right');
          navMenu.style.removeProperty('left');
          return;
        }
        const avatarRect = navAvatar.getBoundingClientRect();
        const menuRect = navMenu.getBoundingClientRect();
        const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
        const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
        const edge = 12;
        const gap = 8;
        const menuWidth = menuRect.width || 220;
        const menuHeight = menuRect.height || 0;
        const left = Math.min(
          Math.max(edge, avatarRect.right - menuWidth),
          Math.max(edge, viewportWidth - menuWidth - edge)
        );
        const top = Math.min(
          avatarRect.bottom + gap,
          Math.max(edge, viewportHeight - menuHeight - edge)
        );
        navMenu.style.position = 'fixed';
        navMenu.style.top = `${Math.round(top)}px`;
        navMenu.style.right = 'auto';
        navMenu.style.left = `${Math.round(left)}px`;
      }
      navAvatar.addEventListener('click', function (event) {
        event.stopPropagation();
        navMenu.classList.toggle('is-open');
        positionNavMenu();
      });
      window.addEventListener('resize', positionNavMenu, { passive: true });
      document.addEventListener('click', function (event) {
        if (!navMenu.contains(event.target) && !navAvatar.contains(event.target)) navMenu.classList.remove('is-open');
      });
    }

    if (btnLoginSignup) btnLoginSignup.addEventListener('click', function (event) { event.preventDefault(); openAuth('login'); });
    if (btnGetStarted) {
      btnGetStarted.addEventListener('click', function (event) {
        if (currentUser || readCache('loggedIn') === '1') return;
        event.preventDefault();
        openAuth('signup');
      });
    }
    // Older pages still point their Start creating links to /login.html.
    // Keep those pages working while routing logged-out visitors to this popup.
    document.addEventListener('click', function (event) {
      const link = event.target.closest && event.target.closest('a');
      if (!link || currentUser || readCache('loggedIn') === '1') return;
      let legacyLoginLink = false;
      let signupMode = link.classList.contains('start-creating-link');
      try {
        const destination = new URL(link.href, location.href);
        legacyLoginLink = destination.origin === location.origin
          && (destination.pathname === '/login.html' || destination.pathname === '/login');
        signupMode = signupMode || destination.searchParams.get('mode') === 'signup';
      } catch (_) {}
      if (!signupMode && !legacyLoginLink) return;
      event.preventDefault();
      openAuth(signupMode ? 'signup' : 'login');
    }, true);
    function closeAiCourseModal() {
      if (!aiCourseModal) return;
      aiCourseModal.classList.remove('is-open');
      aiCourseModal.setAttribute('aria-hidden', 'true');
      document.body.style.removeProperty('overflow');
      if (btnAiCourse) btnAiCourse.focus({ preventScroll: true });
    }
    function openAiCourseModal() {
      if (!aiCourseModal) return;
      if (navMenu) navMenu.classList.remove('is-open');
      aiCourseModal.classList.add('is-open');
      aiCourseModal.setAttribute('aria-hidden', 'false');
      document.body.style.setProperty('overflow', 'hidden');
      if (aiCourseClose) aiCourseClose.focus({ preventScroll: true });
    }
    if (btnAiCourse) {
      btnAiCourse.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        openAiCourseModal();
      });
    }
    if (aiCourseClose) aiCourseClose.addEventListener('click', closeAiCourseModal);
    if (aiCourseModal) {
      aiCourseModal.addEventListener('click', function (event) {
        if (event.target === aiCourseModal) closeAiCourseModal();
      });
      aiCourseModal.querySelectorAll('[data-ai-course-path]').forEach(function (link) {
        link.addEventListener('click', function () {
          try {
            sessionStorage.setItem(AI_COURSE_SKIP_CAPTURE_KEY, link.getAttribute('data-ai-course-path') || '');
          } catch (_) {}
        });
      });
    }
    function closeLanguageModal() {
      if (!languageModal) return;
      languageModal.classList.remove('is-open');
      languageModal.setAttribute('aria-hidden', 'true');
      document.body.style.removeProperty('overflow');
      if (btnLanguage) btnLanguage.focus({ preventScroll: true });
    }
    async function applyLanguageChoice(languageCode) {
      const selectedLanguage = LANGUAGE_META[languageCode] ? languageCode : 'en';
      await saveProfileLanguagePreference(selectedLanguage);
      completeRegistrationLanguageChoice();
      clearRegistrationLanguageChoice();
      const destination = localizedHref(location.href, selectedLanguage);
      if (destination === location.href || destination === `${location.pathname}${location.search}${location.hash}`) {
        closeLanguageModal();
        return;
      }
      window.location.assign(destination);
    }
    async function dismissLanguageModal() {
      if (registrationLanguageChoiceIsRequired()) {
        await applyLanguageChoice('en');
        return;
      }
      closeLanguageModal();
    }
    function openLanguageModal() {
      if (!languageModal) return;
      if (navMenu) navMenu.classList.remove('is-open');
      languageModal.classList.add('is-open');
      languageModal.setAttribute('aria-hidden', 'false');
      document.body.style.setProperty('overflow', 'hidden');
      if (languageClose) languageClose.focus({ preventScroll: true });
    }
    if (btnLanguage) {
      btnLanguage.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        openLanguageModal();
      });
    }
    window.addEventListener(REGISTRATION_LANGUAGE_CHOICE_EVENT, function (event) {
      const requestedUserId = event && event.detail ? event.detail.userId : '';
      if (!currentUser || !currentUser.id || requestedUserId !== currentUser.id) return;
      openLanguageModal();
    });
    if (languageClose) languageClose.addEventListener('click', function () {
      dismissLanguageModal();
    });
    if (languageModal) {
      languageModal.addEventListener('click', function (event) {
        if (event.target === languageModal) dismissLanguageModal();
      });
      languageModal.querySelectorAll('[data-language-code]').forEach(function (button) {
        button.addEventListener('click', async function () {
          const languageCode = button.getAttribute('data-language-code') || 'en';
          await applyLanguageChoice(languageCode);
        });
      });
    }
    if (authClose) authClose.addEventListener('click', closeAuth);
    if (modal) {
      let pointerStartedOnAuthBackdrop = false;
      modal.addEventListener('pointerdown', function (event) {
        pointerStartedOnAuthBackdrop = event.target === modal;
      });
      modal.addEventListener('pointercancel', function () {
        pointerStartedOnAuthBackdrop = false;
      });
      modal.addEventListener('click', function (event) {
        const shouldClose = pointerStartedOnAuthBackdrop && event.target === modal;
        pointerStartedOnAuthBackdrop = false;
        if (shouldClose) closeAuth();
      });
      modal.querySelectorAll('[data-password-target]').forEach(function (button) {
        button.addEventListener('click', function () { togglePasswordVisibility(button); });
      });
    }
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        closeAuth();
        closeAiCourseModal();
        dismissLanguageModal();
      }
    });

    if (btnEmailAuth) {
      btnEmailAuth.addEventListener('click', async function () {
        const attribution = rememberSignupAttributionStart();
        let authAttempt = readAuthFunnelAttempt();
        if (!authAttempt || authAttempt.provider !== 'email') authAttempt = beginAuthFunnelAttempt('email', attribution);
        emailAuthOpenedFromChooser = true;
        setAuthMode(authChooserIntent === 'signup' ? 'signup' : 'email-login');
        focusAuthField('authEmail');
        await recordAuthFunnelEvent('auth_email_option_clicked', authAttempt);
      });
    }
    if (btnAuthSwitch) {
      btnAuthSwitch.addEventListener('click', function () {
        if (authMode === 'signup') {
          emailAuthOpenedFromChooser = false;
          authChooserIntent = 'login';
          setAuthMode('chooser');
          focusAuthField('btnGoogleLogin');
          return;
        }
        emailAuthOpenedFromChooser = false;
        authChooserIntent = 'signup';
        setAuthMode('signup');
        focusAuthField('authEmail');
      });
    }
    if (btnAuthBack) {
      btnAuthBack.addEventListener('click', function () {
        emailAuthOpenedFromChooser = false;
        setAuthMode('chooser');
        focusAuthField('btnGoogleLogin');
      });
    }
    if (btnVerifyBack) {
      btnVerifyBack.addEventListener('click', function () {
        setAuthMode('signup');
        const emailIn = el('authEmail');
        if (emailIn && pendingVerificationEmail) emailIn.value = pendingVerificationEmail;
        focusAuthField('authEmail');
      });
    }

    let emailAuthSubmissionPending = false;
    let emailVerificationSubmissionPending = false;
    let recoveryEmailSubmissionPending = false;
    let passwordRecoverySubmissionPending = false;

    if (btnForgotPassword) {
      btnForgotPassword.addEventListener('click', function () {
        const loginEmail = el('authEmail');
        const recoveryEmail = el('authRecoveryEmail');
        if (recoveryEmail) recoveryEmail.value = String(loginEmail && loginEmail.value || '').trim();
        setAuthMode('forgot-password');
        focusAuthField('authRecoveryEmail');
      });
    }
    if (btnForgotBack) {
      btnForgotBack.addEventListener('click', function () {
        const loginEmail = el('authEmail');
        const recoveryEmail = el('authRecoveryEmail');
        if (loginEmail && recoveryEmail) loginEmail.value = recoveryEmail.value;
        setAuthMode('email-login');
        focusAuthField('authEmail');
      });
    }

    async function submitRecoveryEmail() {
      if (recoveryEmailSubmissionPending) return;
      const emailIn = el('authRecoveryEmail');
      const email = String(emailIn && emailIn.value || '').trim().toLowerCase();
      clearAuthMessage();
      if (!validEmailAddress(email)) {
        setAuthMessage(copy('invalidEmail'), 'error');
        focusAuthField('authRecoveryEmail');
        return;
      }
      if (!sb || !sb.auth) {
        setAuthMessage(copy('recoveryFailed'), 'error');
        return;
      }
      recoveryEmailSubmissionPending = true;
      btnSendRecoveryEmail.disabled = true;
      btnSendRecoveryEmail.setAttribute('aria-busy', 'true');
      btnSendRecoveryEmail.textContent = copy('sendingRecoveryEmail');
      rememberPasswordRecoveryRequest(email);
      try {
        const result = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: passwordRecoveryReturnUrl()
        });
        if (result.error) throw result.error;
        setAuthMessage(copy('recoveryEmailSent'), 'success');
      } catch (error) {
        clearPasswordRecoveryRequest();
        console.warn('Hansora password recovery email failed', error);
        setAuthMessage(copy('recoveryFailed'), 'error');
      } finally {
        recoveryEmailSubmissionPending = false;
        btnSendRecoveryEmail.disabled = false;
        btnSendRecoveryEmail.removeAttribute('aria-busy');
        btnSendRecoveryEmail.textContent = copy('sendRecoveryEmail');
      }
    }

    async function submitPasswordRecovery() {
      if (passwordRecoverySubmissionPending) return;
      const passwordIn = el('authRecoveryPass');
      const repeatIn = el('authRecoveryPassRepeat');
      const password = String(passwordIn && passwordIn.value || '');
      const repeatedPassword = String(repeatIn && repeatIn.value || '');
      clearAuthMessage();
      if (password.length < 6) { setAuthMessage(copy('passwordTooShort'), 'error'); return; }
      if (password !== repeatedPassword) { setAuthMessage(copy('passwordsDoNotMatch'), 'error'); return; }
      if (!sb || !sb.auth) { setAuthMessage(copy('recoveryFailed'), 'error'); return; }
      passwordRecoverySubmissionPending = true;
      btnCompletePasswordRecovery.disabled = true;
      btnCompletePasswordRecovery.setAttribute('aria-busy', 'true');
      btnCompletePasswordRecovery.textContent = copy('updatingPassword');
      try {
        const result = await sb.auth.updateUser({ password: password });
        if (result.error) throw result.error;
        if (passwordIn) passwordIn.value = '';
        if (repeatIn) repeatIn.value = '';
        resetPasswordVisibility(modal || document);
        clearPasswordRecoveryReturn();
        setAuthMessage(copy('passwordUpdated'), 'success');
      } catch (error) {
        console.warn('Hansora password recovery update failed', error);
        setAuthMessage(error && error.message ? error.message : copy('recoveryFailed'), 'error');
      } finally {
        passwordRecoverySubmissionPending = false;
        btnCompletePasswordRecovery.disabled = false;
        btnCompletePasswordRecovery.removeAttribute('aria-busy');
        btnCompletePasswordRecovery.textContent = copy('updatePassword');
      }
    }

    async function submitEmailCredentials() {
      if (emailAuthSubmissionPending) return;
      const emailIn = el('authEmail');
      const passIn = el('authPass');
      const repeatIn = el('authPassRepeat');
      const email = String(emailIn && emailIn.value || '').trim().toLowerCase();
      const password = String(passIn && passIn.value || '');
      const isSignup = authMode === 'signup';
      clearAuthMessage();
      if (!validEmailAddress(email)) { setAuthMessage(copy('invalidEmail'), 'error'); return; }
      if (!password) { setAuthMessage(copy('enterCredentials'), 'error'); return; }
      if (isSignup && password.length < 6) { setAuthMessage(copy('passwordTooShort'), 'error'); return; }
      if (isSignup && password !== String(repeatIn && repeatIn.value || '')) { setAuthMessage(copy('passwordsDoNotMatch'), 'error'); return; }
      if (!sb || !sb.auth) { setAuthMessage(copy(isSignup ? 'signupFailed' : 'loginFailed'), 'error'); return; }

      emailAuthSubmissionPending = true;
      doEmailAuth.disabled = true;
      doEmailAuth.setAttribute('aria-busy', 'true');
      doEmailAuth.textContent = copy(isSignup ? 'creatingAccount' : 'signingIn');
      let authAttempt = null;
      let sessionEstablished = false;
      try {
        const attribution = rememberSignupAttributionStart();
        authAttempt = readAuthFunnelAttempt();
        if (!authAttempt || authAttempt.provider !== 'email') authAttempt = beginAuthFunnelAttempt('email', attribution);
        await recordAuthFunnelEvent(isSignup ? 'auth_email_signup_clicked' : 'auth_email_login_clicked', authAttempt);
        captureAffiliateRef();
        const ref = getStoredAffiliateRef();
        if (ref) rememberAffiliateRef(ref, 'email_password');

        if (isSignup) {
          const signupResult = await sb.auth.signUp({
            email: email,
            password: password,
            options: Object.assign({ data: { hansora_auth_provider: 'email' } }, peekAutomationAuthReturn() ? { emailRedirectTo: oauthReturnUrl() } : {})
          });
          if (signupResult.error) throw signupResult.error;
          if (signupResultMayBeExistingAccount(signupResult)) {
            await recordAuthFunnelEvent('auth_email_existing_account_possible', authAttempt);
            setAuthMessage(copy('emailMayExist'), 'error');
            return;
          }
          pendingVerificationEmail = email;
          if (signupResult.data && signupResult.data.session && signupResult.data.user) {
            clearPendingEmailVerification();
            sessionEstablished = true;
            refreshAnalyticsAuthCache();
            await recordAuthFunnelEvent('auth_email_verified', authAttempt, { userId: signupResult.data.user.id });
            await handleAuthenticatedUser(signupResult.data.user);
            closeAuth();
            return;
          }
          savePendingEmailVerification(email);
          await recordAuthFunnelEvent('auth_email_verification_sent', authAttempt);
          setAuthMode('verify');
          focusAuthField('authOtp');
          return;
        }

        const loginResult = await sb.auth.signInWithPassword({ email: email, password: password });
        if (loginResult.error) throw loginResult.error;
        if (!loginResult.data || !loginResult.data.user) throw new Error(copy('loginFailed'));
        clearPasswordRecoveryRequest();
        sessionEstablished = true;
        await handleAuthenticatedUser(loginResult.data.user);
        closeAuth();
      } catch (error) {
        if (!sessionEstablished) await recordAuthFunnelFailure(error, authAttempt);
        setAuthMessage(readableEmailAuthError(error, isSignup ? 'signupFailed' : 'loginFailed'), 'error');
      } finally {
        emailAuthSubmissionPending = false;
        doEmailAuth.disabled = false;
        doEmailAuth.removeAttribute('aria-busy');
        doEmailAuth.textContent = authMode === 'signup' ? copy('createAccountButton') : copy('logIn');
      }
    }

    async function submitVerificationCode() {
      if (emailVerificationSubmissionPending) return;
      const otpIn = el('authOtp');
      const token = String(otpIn && otpIn.value || '').replace(/\s+/g, '');
      const email = String(pendingVerificationEmail || '').trim().toLowerCase();
      clearAuthMessage();
      if (!email || !token) { setAuthMessage(copy('verificationFailed'), 'error'); return; }
      emailVerificationSubmissionPending = true;
      btnVerifyEmail.disabled = true;
      btnVerifyEmail.setAttribute('aria-busy', 'true');
      btnVerifyEmail.textContent = copy('verifyingCode');
      try {
        const verification = await sb.auth.verifyOtp({ email: email, token: token, type: 'email' });
        if (verification.error) throw verification.error;
        const user = verification.data && verification.data.user;
        if (!user) throw new Error(copy('verificationFailed'));
        clearPendingEmailVerification();
        refreshAnalyticsAuthCache();
        const authAttempt = readAuthFunnelAttempt();
        await recordAuthFunnelEvent('auth_email_verified', authAttempt, { userId: user.id });
        await handleAuthenticatedUser(user);
        pendingVerificationEmail = '';
        closeAuth();
      } catch (error) {
        await recordAuthFunnelEvent('auth_email_verification_failed', readAuthFunnelAttempt(), {
          errorReason: error && error.message ? error.message : error
        });
        setAuthMessage(readableEmailAuthError(error, 'verificationFailed'), 'error');
      } finally {
        emailVerificationSubmissionPending = false;
        btnVerifyEmail.disabled = false;
        btnVerifyEmail.removeAttribute('aria-busy');
        btnVerifyEmail.textContent = copy('verifyCode');
      }
    }

    if (authForm) {
      authForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (authMode === 'verify') submitVerificationCode();
        else if (authMode === 'forgot-password') submitRecoveryEmail();
        else if (authMode === 'recovery') submitPasswordRecovery();
        else if (authMode === 'email-login' || authMode === 'signup') submitEmailCredentials();
      });
    }
    if (btnResendCode) {
      btnResendCode.addEventListener('click', async function () {
        if (!pendingVerificationEmail || !sb || !sb.auth) { setAuthMessage(copy('verificationFailed'), 'error'); return; }
        clearAuthMessage();
        btnResendCode.disabled = true;
        btnResendCode.setAttribute('aria-busy', 'true');
        const authAttempt = readAuthFunnelAttempt();
        await recordAuthFunnelEvent('auth_email_verification_resend_clicked', authAttempt);
        try {
          const resend = await sb.auth.resend({ type: 'signup', email: pendingVerificationEmail });
          if (resend.error) throw resend.error;
          savePendingEmailVerification(pendingVerificationEmail);
          await recordAuthFunnelEvent('auth_email_verification_resent', authAttempt);
          setAuthMessage(copy('codeResent'), 'success');
        } catch (error) {
          await recordAuthFunnelEvent('auth_email_verification_resend_failed', authAttempt, {
            errorReason: error && error.message ? error.message : error
          });
          setAuthMessage(readableEmailAuthError(error, 'verificationFailed'), 'error');
        } finally {
          btnResendCode.disabled = false;
          btnResendCode.removeAttribute('aria-busy');
        }
      });
    }

    // App: Sign in with Apple (required by Apple next to Google). Same flow as Google.
    const btnAppleLogin = el('btnAppleLogin');
    if (btnAppleLogin) {
      btnAppleLogin.addEventListener('click', async function () {
        // App: Apple's native sheet (app-shim.js), never the web sign-in.
        if (window.__hansoraNativeApple) { window.__hansoraNativeApple(btnAppleLogin); return; }
        setAuthMessage('Opening Apple login…', 'info');
        try {
          rememberSignupOfferOAuthStart();
          const { error } = await sb.auth.signInWithOAuth({ provider: 'apple', options: { redirectTo: oauthReturnUrl() } });
          if (error) throw error;
        } catch (error) {
          setAuthMessage(error.message || 'Apple login failed.', 'error');
        }
      });
    }

    if (btnGoogleLogin) {
      btnGoogleLogin.addEventListener('click', async function () {
        setAuthMessage(copy('openingGoogle'), 'info');
        let authAttempt = null;
        try {
          const attribution = rememberSignupAttributionStart();
          authAttempt = beginAuthFunnelAttempt('google', attribution);
          await recordAuthFunnelEvent('auth_google_clicked', authAttempt);
          captureAffiliateRef();
          const ref = getStoredAffiliateRef();
          if (ref) rememberAffiliateRef(ref, 'google_oauth');
          rememberSignupOfferOAuthStart();
          const { error } = await sb.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: oauthReturnUrl() }
          });
          if (error) throw error;
        } catch (error) {
          await recordAuthFunnelFailure(error, authAttempt);
          setAuthMessage(error.message || copy('googleFailed'), 'error');
        }
      });
    }

    if (btnTelegramLogin) {
      btnTelegramLogin.addEventListener('click', async function () {
        setAuthMessage(copy('openingTelegram'), 'info');
        btnTelegramLogin.disabled = true;
        btnTelegramLogin.setAttribute('aria-busy', 'true');
        let authAttempt = null;
        try {
          const attribution = rememberSignupAttributionStart();
          authAttempt = beginAuthFunnelAttempt('telegram', attribution);
          await recordAuthFunnelEvent('auth_telegram_clicked', authAttempt);
          captureAffiliateRef();
          const ref = getStoredAffiliateRef();
          if (ref) rememberAffiliateRef(ref, 'telegram_oauth');
          rememberSignupOfferOAuthStart();
          rememberTelegramOAuthStart();
          const { error } = await sb.auth.signInWithOAuth({
            provider: 'custom:telegram',
            options: { redirectTo: oauthReturnUrl() }
          });
          if (error) throw error;
        } catch (error) {
          await recordAuthFunnelFailure(error, authAttempt);
          showTelegramOAuthFailure(error && error.message ? error.message : copy('tryAgain'));
        }
      });
    }

    if (btnLogout) {
      btnLogout.addEventListener('click', async function () {
        if (sb) await sb.auth.signOut({ scope: 'local' });
        window.location.replace(localizedHref('/index.html'));
      });
    }
  }

  async function restoreSession() {
    if (!sb) {
      showLoggedOutUI();
      return;
    }
    const startedRevision = authUiRevision;
    try {
      // getSession() restores the persisted browser session. Running a
      // separate getUser() request here races with INITIAL_SESSION and can
      // return late after the authenticated UI has already been rendered.
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      const session = data && data.session ? data.session : null;
      const user = session && session.user ? session.user : null;
      if (!user) {
        if ((currentUser && currentUser.id) || authUiRevision !== startedRevision) return;
        showLoggedOutUI();
        if (telegramOAuthWasStarted()) {
          showTelegramOAuthFailure(telegramOAuthReturnError());
        }
        return;
      }
      if (authUiRevision !== startedRevision) return;
      await handleAuthenticatedUser(user);
    } catch (error) {
      console.warn('Hansora header session restore failed', error);
      // Network/storage restoration errors are not proof of logout. Preserve
      // any authenticated UI/cache and wait for Supabase's auth-state event.
      if ((currentUser && currentUser.id) || authUiRevision !== startedRevision || readCache('loggedIn') === '1') return;
      showLoggedOutUI();
    }
  }

  function handleAuthenticatedUser(user) {
    if (!user || !user.id) return Promise.resolve(null);
    // OpenAI Ads: hashed user matching + one-time sign-up event (public/oai-ads.js).
    try { if (typeof window.hansoraOaiUser === 'function') window.hansoraOaiUser(user); else window.__hansoraOaiPendingUser = user; } catch (_) {}
    const userId = user.id;
    const pendingHandling = authenticatedUserHandlingPromises.get(userId);
    if (pendingHandling) return pendingHandling;

    const handling = handleAuthenticatedUserOnce(user).finally(function () {
      if (authenticatedUserHandlingPromises.get(userId) === handling) {
        authenticatedUserHandlingPromises.delete(userId);
      }
    });
    authenticatedUserHandlingPromises.set(userId, handling);
    return handling;
  }

  // ChatGPT/Claude connections leave for the OAuth consent page right after login, before the
  // normal success tracking below runs. Record the same events first, but never hold the visitor
  // for more than a few seconds.
  async function recordAuthCompletionBeforeLeaving(user, profile, authAttempt) {
    const funnelWrites = authCallbackArrivalWrite.then(function () {
      return recordAuthFunnelEvent('auth_success', authAttempt, { userId: user.id });
    }).then(async function (authSuccessRecorded) {
      if (authAttempt && (profile.__hansoraNewSignup || isRecentlyCreatedAccount(user))) {
        if (await recordRegistrationCompletedOnce(authAttempt, user.id)) clearAuthFunnelAttempt();
      } else if (authSuccessRecorded) {
        clearAuthFunnelAttempt();
      }
    });
    const attributionWrite = recordSignupAttribution(user).catch(function (error) {
      console.warn('Hansora signup attribution failed', error);
      return false;
    });
    await Promise.race([
      Promise.allSettled([funnelWrites, attributionWrite]),
      new Promise(function (resolve) { setTimeout(resolve, 3000); })
    ]);
  }

  async function handleAuthenticatedUserOnce(user) {
    const authAttempt = readAuthFunnelAttempt();
    clearTelegramOAuthStart();
    const pendingCourseReturn = getPendingCourseAuthReturn() || getPendingAiCourseOrigin();
    const pendingAttribution = readSignupAttributionStart();
    if (pendingAttribution) restoreExistingAnalyticsSessionId(pendingAttribution.sessionId);
    refreshAnalyticsAuthCache();
    let profile;
    try {
      profile = await getOrCreateProfile(user);
    } catch (error) {
      await recordAuthFunnelFailure(
        `Profile creation failed: ${error && error.message ? error.message : 'unknown error'}`,
        authAttempt,
        user.id
      );
      throw error;
    }
    showLoggedInUI(profile, user);
    const automationReturn = takeAutomationAuthReturn();
    if (automationReturn) {
      window.location.replace(automationReturn);
      return profile;
    }
    const pendingMcpReturn = getPendingMcpAuthReturn();
    if (pendingMcpReturn) {
      clearPendingMcpAuthReturn();
      await recordAuthCompletionBeforeLeaving(user, profile, authAttempt);
      window.location.replace(pendingMcpReturn);
      return profile;
    }
    // Buy clicked while logged out on a pricing page (or the history page opened logged out), and Google brought the
    // user to another page: go back there (that page reads and clears what was saved).
    const pageReturnPath = pendingPageReturn();
    if (pageReturnPath && pageReturnPath.split('?')[0] !== location.pathname) {
      window.location.replace(pageReturnPath);
      return profile;
    }
    const newAccountNeedsLanguage = !registrationLanguageChoiceIsCompleted(user) && (
      profile.__hansoraNewSignup || isRecentlyCreatedAccount(user)
    );
    if (newAccountNeedsLanguage) storeRegistrationLanguageChoice(user);
    if (registrationLanguageChoiceIsRequired(user)) {
      window.dispatchEvent(new CustomEvent(REGISTRATION_LANGUAGE_CHOICE_EVENT, {
        detail: { userId: user.id }
      }));
    }
    if (pendingCourseReturn && normalizeAiCoursePath(location.pathname) !== pendingCourseReturn) {
      clearPendingCourseAuthReturn();
      window.location.replace(pendingCourseReturn);
      return profile;
    }
    clearPendingCourseAuthReturn();
    const authSuccessWrite = authCallbackArrivalWrite.then(function () {
      return recordAuthFunnelEvent('auth_success', authAttempt, {
        userId: user.id
      });
    });
    const attributionWrite = recordSignupAttribution(user).catch(function (error) {
      console.warn('Hansora signup attribution failed', error);
      return false;
    });
    const authSuccessRecorded = await authSuccessWrite;
    await attributionWrite;
    if (authAttempt && (profile.__hansoraNewSignup || isRecentlyCreatedAccount(user))) {
      const registrationRecorded = await recordRegistrationCompletedOnce(authAttempt, user.id);
      if (registrationRecorded) clearAuthFunnelAttempt();
    } else if (authSuccessRecorded) {
      clearAuthFunnelAttempt();
    }
    const languageRedirected = registrationLanguageChoiceIsRequired(user)
      ? false
      : await synchronizeProfileLanguage(user);
    if (languageRedirected) return profile;
    loadSubscriptionForUser(user).catch(function (error) {
      console.warn('Hansora subscription background read failed', error);
    });
    await registerAffiliateReferral(user);
    handleSignupOffer(user, profile);
    return profile;
  }

  function bindAuthStateChanges() {
    if (!sb || !sb.auth || typeof sb.auth.onAuthStateChange !== 'function') return;
    sb.auth.onAuthStateChange(function (event, session) {
      const user = session && session.user ? session.user : null;
      if (event === 'PASSWORD_RECOVERY') {
        rememberPasswordRecoveryRequest(user && user.email ? user.email : '');
        openPasswordRecovery();
        return;
      }
      const pendingRecovery = readPasswordRecoveryRequest();
      if (event === 'INITIAL_SESSION' && user && pendingRecovery && pendingRecovery.requestedWhileAuthenticated !== true) {
        openPasswordRecovery();
        return;
      }
      if (!user) {
        if (event === 'SIGNED_OUT') showLoggedOutUI({ force: true });
        return;
      }
      setTimeout(function () {
        handleAuthenticatedUser(user).catch(function (error) {
          console.warn('Hansora auth state handling failed', error);
        });
      }, 0);
    });
  }

  function exposeApi() {
    if (!currentSubscription) publishSubscriptionState(buildSubscriptionState(null));
    window.HansoraHeader = {
      refreshCredits,
      setCredits: setCreditsDisplay,
      saveCredits: setCredits,
      addCredits,
      useCredits,
      refreshSubscription: function () {
        return currentUser ? loadSubscriptionForUser(currentUser, { force: true }) : Promise.resolve(currentSubscription);
      },
      getSubscription: function () { return currentSubscription; },
      isUnlimitedModel,
      getCurrentUser: function () { return currentUser; },
      getAccessToken: function () {
        if (!sb || !sb.auth || typeof sb.auth.getSession !== 'function') return Promise.resolve('');
        return sb.auth.getSession().then(function (result) {
          return result && result.data && result.data.session ? result.data.session.access_token || '' : '';
        });
      },
      getCurrentCredits: function () { return currentCredits; },
      // Lets other scripts (public/chatgpt-offer.js) save a named event for the signed-in person in click_events.
      recordEvent: function (name, details) { return recordRegisteredClickEvent(name, details); },
      toDisplayCredits,
      creditDisplayMultiplier: CREDIT_DISPLAY_MULTIPLIER,
      openAuth,
      closeAuth,
      startCreditsPolling,
      showSignupOfferNow: function () {
        const user = currentUser || { id: 'debug' };
        showSignupOffer(user, true);
      },
      // The tool pages call this when a generation needs more credits than the visitor has.
      showPricingOfferNow: function () {
        showOutOfCreditsPopup('tool');
      },
      resetSignupOffer: function () {
        const user = currentUser;
        if (!user || !user.id) return false;
        try {
          localStorage.removeItem(offerDismissedKey(user));
          localStorage.removeItem(offerPendingKey(user));
          localStorage.removeItem(SIGNUP_OFFER_OAUTH_STARTED_KEY);
        } catch (_) {}
        return true;
      }
    };
    window.refreshCredits = refreshCredits;
    window.hansoraCredits = { addCredits, useCredits, setCredits };
    window.hansoraSubscription = {
      refresh: window.HansoraHeader.refreshSubscription,
      get: window.HansoraHeader.getSubscription,
      isUnlimitedModel
    };
  }

  captureAffiliateRef();
  captureAiCourseOrigin();
  captureCampaignAttribution();
  captureMcpAuthReturn();

  ready(function () {
    captureAffiliateRef();
    captureAiCourseOrigin();
    captureCampaignAttribution();
    applyOfferPopupPageMode();
    applyTelegramViewportFix();
    injectHeaderStyles();
    injectHeader();
    bindCreditsPill();
    injectAuthModal();
    watchOutOfCreditsMessages();
    addOutOfCreditsBar();
    if (!document.getElementById('hansoraFeedbackScript')) {
      const feedbackScript = document.createElement('script');
      feedbackScript.id = 'hansoraFeedbackScript';
      feedbackScript.src = '/feedback.js?v=1';
      document.head.appendChild(feedbackScript);
    }
    // Pages that forget to load the Supabase library would otherwise show every visitor as
    // logged out. Load it here when missing, then restore the session as usual.
    withSupabaseLibrary(startHeaderSession);
  });

  function withSupabaseLibrary(callback) {
    if (window.supabase && window.supabase.createClient) { callback(); return; }
    let done = false;
    const finish = function () { if (!done) { done = true; callback(); } };
    let script = document.querySelector('script[data-hansora-supabase]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
      script.async = true;
      script.setAttribute('data-hansora-supabase', '1');
      document.head.appendChild(script);
    }
    script.addEventListener('load', finish, { once: true });
    script.addEventListener('error', finish, { once: true });
    setTimeout(finish, 10000);
  }

  // The welcome offer for people who never bought (public/chatgpt-offer.js): loaded after the page.
  // It shows nothing unless the server says this person has a running offer.
  function loadChatgptOffer() {
    // App: the website welcome offer sells through website checkout, which store apps may not show.
    if (document.documentElement.classList.contains('hansora-app')) return;
    // Inside a frame only the pricing page shows it (the pricing popup the header opens for new users).
    if (window.top !== window.self && !/^\/pricing(_ru|_arm)?(\.html)?\/?$/.test(location.pathname)) return;
    if (document.querySelector('script[data-chatgpt-offer]')) return;
    // Signed in, on a pricing page, or a logged-out visitor whose offer clock is already running in this browser.
    let needed = /^\/pricing(_ru|_arm)?(\.html)?\/?$/.test(location.pathname);
    try {
      if (localStorage.getItem('hansora:cgoffer:anon')) needed = true;
      for (let i = 0; !needed && i < localStorage.length; i++) {
        if (/^sb-.*-auth-token$/.test(localStorage.key(i) || '')) needed = true;
      }
    } catch (_) {}
    if (!needed) return;
    const script = document.createElement('script');
    script.src = '/chatgpt-offer.js';
    script.defer = true;
    script.setAttribute('data-chatgpt-offer', '1');
    document.head.appendChild(script);
  }

  // Someone opened hansora.co from the account link ChatGPT shows when credits run out
  // (?from=chatgpt_credits). Recorded once per visit, so we can count: stopped for credits
  // in ChatGPT -> opened the link -> bought.
  function recordChatgptCreditsLinkOpen() {
    let params;
    try { params = new URLSearchParams(location.search || ''); } catch (_) { return; }
    const from = params.get('from');
    if (!from || !/^chatgpt_[a-z_]{1,40}$/.test(from)) return;
    const eventName = `${from}_link_opened`;
    try {
      params.delete('from');
      const query = params.toString();
      history.replaceState(history.state, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash || ''}`);
    } catch (_) {}
    try {
      if (sessionStorage.getItem('hansora:' + eventName)) return;
      sessionStorage.setItem('hansora:' + eventName, '1');
    } catch (_) {}
    const pagePath = location.pathname;
    // Sign-in and the analytics consent mode load a moment after the page: try a few times.
    function attempt(triesLeft) {
      recordRegisteredClickEvent(eventName, { elementType: 'link', elementId: from, destination: pagePath })
        .then(function (recorded) {
          if (recorded) return;
          const visitorId = analyticsVisitorId();
          if (!visitorId) {
            if (triesLeft > 0) setTimeout(function () { attempt(triesLeft - 1); }, 1500);
            return;
          }
          fetch(`${SUPABASE_URL}/rest/v1/anonymous_click_events`, {
            method: 'POST',
            keepalive: true,
            headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, Prefer: 'return=minimal' },
            body: JSON.stringify({
              visitor_id: visitorId,
              session_id: analyticsSessionId(),
              event_name: 'click',
              element_type: 'link',
              element_id: from,
              element_label: eventName,
              destination: pagePath,
              page_path: pagePath.slice(0, 300),
              device_type: window.matchMedia && window.matchMedia('(max-width: 900px)').matches ? 'mobile' : 'desktop',
              consent_version: ANALYTICS_CONSENT_VERSION
            })
          }).catch(function () {});
        })
        .catch(function () {});
    }
    attempt(5);
  }

  function startHeaderSession() {
    ensureSupabaseClient();
    exposeApi();
    loadSalesAgentWidget();
    bindEvents();
    bindGlobalClickTracking();
    recordChatgptCreditsLinkOpen();
    loadChatgptOffer();
    bindCourseLessonFunnelTracking();
    preserveAffiliateRefAcrossPageLinks();
    authCallbackArrivalWrite = captureAuthCallbackArrival().catch(function (error) {
      console.warn('Hansora auth callback tracking failed', error);
      return false;
    });
    const passwordRecoveryReturn = isPasswordRecoveryReturn();
    bindAuthStateChanges();
    if (passwordRecoveryReturn) {
      openPasswordRecovery();
      initializeRegionalAnalyticsConsent();
      return;
    }
    restoreSession().then(function () {
      if (getPendingMcpAuthReturn() && !currentUser) openAuth('login');
    }).finally(initializeRegionalAnalyticsConsent);
  }
})();
