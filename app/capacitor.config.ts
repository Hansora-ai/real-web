import type { CapacitorConfig } from '@capacitor/cli';

// The app's own files are in web/: a separate copy of the website's pages, design and functions, changed for the app.
// The app never opens hansora.co pages; it only calls the same server (login, credits, generations, chats).
// App-only parts: web/app/app-shim.js and web/app/app.css.
// The bundle ID can never change after the first store release.
const config: CapacitorConfig = {
  appId: 'co.hansora.app',
  appName: 'Hansora',
  webDir: 'web',
  backgroundColor: '#08090c',
  appendUserAgent: 'HansoraApp',
  ios: {
    contentInset: 'never', scheme: 'Hansora',
    // Push notifications (@capacitor/push-notifications) are Android-only until the iPhone app has its own push key.
    // Rewarded ads (@capacitor-community/admob) are Android-only for now: the iPhone app stays as it is until the
    // App Store privacy answers are updated for Google's ad SDK. Every other plugin is listed here.
    includePlugins: [
      '@capacitor-community/apple-sign-in', '@capacitor/app', '@capacitor/browser', '@capacitor/file-transfer',
      '@capacitor/filesystem', '@capacitor/network', '@capacitor/share', '@capacitor/splash-screen',
      '@capacitor/status-bar', '@revenuecat/purchases-capacitor',
    ],
  },
  android: { adjustMarginsForEdgeToEdge: 'auto' },
  plugins: {
    // Server calls go through the phone's native HTTP, so hansora.co needs no changes.
    CapacitorHttp: { enabled: true },
    // Logo + "Hansora AI" stays until the first page is ready (app-shim.js hides it), at most 6 seconds.
    SplashScreen: { launchShowDuration: 6000, launchAutoHide: true, launchFadeOutDuration: 250, backgroundColor: '#08090c', showSpinner: false },
    // White time and battery on Hansora's dark background.
    StatusBar: { style: 'DARK', backgroundColor: '#08090c', overlaysWebView: false },
  },
};

export default config;
