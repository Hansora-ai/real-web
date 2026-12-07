# Headless Chrome (with H.264) + Node, from the Playwright image that matches package.json.
FROM mcr.microsoft.com/playwright:v1.63.0-noble
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.mjs origin.mjs ./
ENV NODE_ENV=production
USER pwuser
CMD ["node", "server.mjs"]
