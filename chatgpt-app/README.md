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

