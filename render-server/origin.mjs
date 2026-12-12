// Only Hansora's own site (and its Netlify previews) may be opened: the render server can't be used as an open browser.
export const allowedOrigin = (origin) => /^https:\/\/(hansora\.co|www\.hansora\.co|[a-z0-9-]+--webhansora\.netlify\.app)$/.test(String(origin || ""));
