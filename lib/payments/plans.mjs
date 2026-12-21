// Hansora Creative monthly plans: the credits each paid month adds (stored credits; the site shows ×10, so 250 = 2,500)
// and the models that are unlimited on the plan. Used by the Dodo and Creem webhooks.
// Hansora Automation plans are in lib/automation/billing.mjs (AUTOMATION_PLANS).
export const SUBSCRIPTION_PLANS = {
  premium_monthly: {
    monthlyCredits: 250,
    unlimitedModels: [
      "Nano Banana 2 Lite",
      "Nano Banana 2 1K",
      "Z Image",
      "GPT Image 2 1K",
      "Seedream 5.0 Lite",
      "Grok Video 6s"
    ]
  },
  pro_monthly: {
    monthlyCredits: 450,
    unlimitedModels: [
      "Nano Banana 2 Lite",
      "Nano Banana 2 1K",
      "Z Image",
      "GPT Image 2 1K",
      "Seedream 5.0 Lite",
      "Grok Video 6s",
      "Veo 3.1 Lite 720p 8s"
    ]
  },
  pro_max_monthly: {
    monthlyCredits: 1000,
    unlimitedModels: [
      "Nano Banana 2 Lite",
      "Nano Banana 2 1K-2K",
      "Z Image",
      "GPT Image 2 1K-2K",
      "Seedream 5.0 Lite",
      "Wan 2.7 Image",
      "Grok Video 6s",
      "Veo 3.1 Lite 1080p 8s",
      "Kling 2.5 Turbo 1080p 5s"
    ]
  }
};
