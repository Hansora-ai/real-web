FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
# Without npm's download cache: it doubled the largest piece that every deployment uploads.
RUN npm ci --omit=dev --no-audit --no-fund && rm -rf /root/.npm
COPY netlify.toml ./
COPY scripts ./scripts
COPY lib ./lib
COPY netlify/functions ./netlify/functions
COPY public ./public
COPY cloudflare/container ./cloudflare/container
# Same step as on Netlify: it also puts Creem moderation around every generator.
RUN node scripts/build-netlify-functions.mjs
USER node
EXPOSE 8080
CMD ["node", "cloudflare/container/server.mjs"]
