# Hansora render server (Motion Studio and Video Editor in ChatGPT)

Runs the website's own Motion Studio in a headless Chrome on Google Cloud Run, so a ChatGPT user gets a finished
MP4 without a browser of their own. It also runs the Video Editor with ffmpeg (`edit.mjs`): `/measure` (length and
size of the clips), `/analyze` (contact sheets, scene changes, silences and speech for the AI editor) and `/edit`
(the edit plan becomes one MP4). It keeps no secrets except `RENDER_SECRET`, which only lets Hansora send jobs.

## One-time setup (about 15 minutes)

1. Open https://console.cloud.google.com, sign in, create a project (for example `hansora-render`) and add a
   billing account (a card is required even for the free monthly allowance).
2. Budget alert: Billing → Budgets & alerts → Create budget → amount $5 → alerts at 50%, 90%, 100% (email).
3. Open Cloud Shell (the `>_` button at the top right) and run, one line at a time:

   ```
   git clone https://github.com/Hansora-ai/real-web.git && cd real-web/render-server
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
   SECRET=$(openssl rand -hex 32); echo "$SECRET"
   gcloud run deploy hansora-render --source . --region us-central1 --allow-unauthenticated \
     --memory 4Gi --cpu 2 --concurrency 1 --timeout 3600 --max-instances 3 --set-env-vars RENDER_SECRET=$SECRET
   ```

   Copy the secret that `echo` printed and the `Service URL` at the end (https://hansora-render-….run.app).
   `--allow-unauthenticated` only opens the door to the server: every job still needs the secret.
4. Netlify → Site configuration → Environment variables, add:
   - `MOTION_RENDER_URL` = the Service URL
   - `MOTION_RENDER_SECRET` = the secret
   Then redeploy the site. Motion Studio appears in ChatGPT only once both are set.

## Check

`curl https://hansora-render-….run.app/health` answers `{"ok":true}`.

## Update after a code change to render-server/

Run the same `gcloud run deploy` line again in Cloud Shell (after `git pull`), with the same secret.
