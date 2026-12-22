# Hansora Automation ChatGPT app package

Upload `hansora-automation.zip` at https://platform.openai.com/plugins ("Upload new or existing plugin").
The server it points to is `https://hansora.co/automation/app/mcp` (an address of its own: OpenAI lets each address belong to one app; the developer-mode connector uses `/automation/v2/mcp`) (netlify/functions/automation-mcp.mjs).

Before submitting, replace `REPLACE_WITH_DEMO_VIDEO_LINK` in `hansora-automation/plugin.json` with the demo video link and rebuild the ZIP:

    cd chatgpt-app/hansora-automation && zip -r -X ../hansora-automation.zip plugin.json mcp.json assets

The review test cases use the demo account's AI employee "Demo Bakery".

# Hansora Music & Sounds ChatGPT app package

Upload `hansora-music.zip` at https://platform.openai.com/plugins ("Upload new or existing plugin").
The server it points to is `https://hansora.co/music/app/mcp`. It runs on the Hansora AI server (netlify/functions/hansora-mcp.mjs) with the same login and credits, and shows only music and sound effects (lib/hansora-mcp/apps.mjs). To test it in ChatGPT developer mode, add the connector `https://hansora.co/music/mcp`.

Before submitting, replace `REPLACE_WITH_DEMO_VIDEO_LINK` in `hansora-music/plugin.json` with the demo video link and rebuild the ZIP:

    cd chatgpt-app/hansora-music && zip -r -X ../hansora-music.zip plugin.json mcp.json assets

Domain verification: if the portal shows the same challenge token as `netlify/functions/openai-apps-challenge.mjs`, nothing changes. If it shows a different token, do not replace the existing one: the app needs its own hostname (OpenAI's submission docs).


# Hansora Audio ChatGPT app package

Upload `hansora-audio.zip` at https://platform.openai.com/plugins ("Upload new or existing plugin").
The server it points to is `https://hansora.co/audio/app/mcp`. It runs on the Hansora AI server (netlify/functions/hansora-mcp.mjs) with the same login and credits, and shows only text to speech, speech to text and voice cleaning (lib/hansora-mcp/apps.mjs). To test it in ChatGPT, add the custom MCP server `https://hansora.co/audio/mcp` and turn Hansora AI off while testing (its tools have the same names).

Speech to text and voice cleaning need an audio file attached in the chat (MP3, WAV, M4A, AAC, OGG or FLAC). Speech to text costs 1.2 credits per started minute of audio.

    cd chatgpt-app/hansora-audio && zip -r -X ../hansora-audio.zip plugin.json mcp.json assets

# Hansora Photo Animator ChatGPT app package

Upload `hansora-photo-animator.zip` at https://platform.openai.com/plugins ("Upload new or existing plugin").
The server it points to is `https://hansora.co/photo-animator/app/mcp`. It runs on the Hansora AI server with the same login, credits and Creem moderation, and shows only photo animation with HappyWan, Magi 2, Kling 4 and Grok (plus the card's 1080p upscale). ChatGPT asks the user which model to use, with each one's credits. To test it in ChatGPT, add the custom MCP server `https://hansora.co/photo-animator/mcp` and turn Hansora AI off while testing (its tools have the same names).

    cd chatgpt-app/hansora-photo-animator && zip -r -X ../hansora-photo-animator.zip plugin.json mcp.json assets

# Hansora Ads ChatGPT app package

Upload `hansora-ads.zip` at https://platform.openai.com/plugins ("Upload new or existing plugin").
The server it points to is `https://hansora.co/ads/app/mcp`. It runs on the Hansora AI server with the same login, credits and Creem moderation. It makes video ads from a product photo, a website link (`read_product_page`, public pages only) or a short description, one to five at a time. ChatGPT offers HappyWan (recommended), Seedance 2.5, Kling 4 and Magi 2 with the credits of each; any other video model (for example Grok) works when the user names it. To test it in ChatGPT, add the custom MCP server `https://hansora.co/ads/mcp` and turn Hansora AI off while testing (its tools have the same names).

    cd chatgpt-app/hansora-ads && zip -r -X ../hansora-ads.zip plugin.json mcp.json assets

# Hansora Upscaler ChatGPT app package

Upload `hansora-upscaler.zip` at https://platform.openai.com/plugins ("Upload new or existing plugin").
The server it points to is `https://hansora.co/upscaler/app/mcp`. It runs on the Hansora AI server with the same login and credits, and starts every upscale through the website's `run-upscale` (Creem moderation, the verified price and the credit charge are all there). Videos go to 1080p, 2K or 4K (up to 60 seconds, 50 MB), images to 2K, 4K or 8K (up to 20 MB). `quote_upscale` checks the file and returns the price without charging; `upscale_media` starts it only at that price. To test it in ChatGPT, add the custom MCP server `https://hansora.co/upscaler/mcp`.

    cd chatgpt-app/hansora-upscaler && zip -r -X ../hansora-upscaler.zip plugin.json mcp.json assets

# Hansora UGC Avatar ChatGPT app package

Upload `hansora-ugc-avatar.zip` at https://platform.openai.com/plugins ("Upload new or existing plugin").
The server it points to is `https://hansora.co/ugc/app/mcp`. It runs on the Hansora AI server with the same login, credits and Creem moderation. An invented presenter talks to the camera about the user's product (from a photo, a website link through `read_product_page`, or a description), one to five videos at a time. For English or Chinese speech ChatGPT offers HappyWan (recommended), Seedance 2.5, Kling 4 and Magi 2; for any other language only Gemini Omni 1.2 Flash (up to 15 seconds per video; longer scripts are split into parts). Presenters are always invented people: no real people and no photo of a real person as the presenter. To test it in ChatGPT, add the custom MCP server `https://hansora.co/ugc/mcp`.

    cd chatgpt-app/hansora-ugc-avatar && zip -r -X ../hansora-ugc-avatar.zip plugin.json mcp.json assets

# Hansora Video Editor ChatGPT app package

Upload `hansora-video-editor.zip` at https://platform.openai.com/plugins ("Upload new or existing plugin").
The server it points to is `https://hansora.co/video-editor/app/mcp`. It runs on the Hansora AI server with the same login and credits. The user attaches 1 to 10 clips (up to 2 minutes together); `quote_video_edit` copies them to Hansora's storage through the render server, measures them and returns the price without charging; `start_video_edit` measures again, runs Creem moderation, charges once and starts the background run (`video-editor-background`): the render server analyses the clips (contact sheets, speech, per-second shot scores), Claude Opus 5.5 writes the edit plan, and the render server renders it with ffmpeg. Any failure gives the credits back. It needs the render server (`render-server/`, redeployed with ffmpeg). To test it in ChatGPT, add the custom MCP server `https://hansora.co/video-editor/mcp`.

    cd chatgpt-app/hansora-video-editor && zip -r -X ../hansora-video-editor.zip plugin.json mcp.json assets

# Hansora Photo to 3D ChatGPT app package

Upload `hansora-photo-to-3d.zip` at https://platform.openai.com/plugins ("Upload new or existing plugin").
The server it points to is `https://hansora.co/photo-to-3d/app/mcp`. It runs on the Hansora AI server with the same login and credits. The user attaches a photo of an object (and up to 5 more from other sides) and chooses the quality (low to ultra), colours (4K, 8K or none) and file format (GLB, USDZ, STL, 3MF, OBJ, FBX, USD); `quote_3d_model` saves the photos and returns the price for these choices without charging; `start_3d_model` runs Creem moderation, charges once and starts KIE Seed3D 3.0 (`lib/photo-to-3d/run.mjs`). KIE's callback (`photo-to-3d-background`) unpacks the model ZIP into Hansora's storage, and `photo-to-3d-sweep` saves models whose callback was lost and refunds failed or stuck runs. The card shows the model in 3D (`public/vendor/hansora-3d-viewer.js`, built from `scripts/viewer-3d/`), with Download and a full viewer at `https://hansora.co/3d-viewer.html`. To test it in ChatGPT, add the custom MCP server `https://hansora.co/photo-to-3d/mcp`.

    cd chatgpt-app/hansora-photo-to-3d && zip -r -X ../hansora-photo-to-3d.zip plugin.json mcp.json assets
