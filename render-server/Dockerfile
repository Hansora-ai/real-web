# Headless Chrome (with H.264) + Node, from the Playwright image that matches package.json.
FROM mcr.microsoft.com/playwright:v1.63.0-noble
# ffmpeg for the Video Editor; Noto fonts so captions and text show in most languages.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-noto-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.mjs origin.mjs edit.mjs ./
# Title and caption fonts (Poppins, SIL Open Font License, see fonts/OFL.txt).
COPY fonts ./fonts
ENV NODE_ENV=production
USER pwuser
CMD ["node", "server.mjs"]
