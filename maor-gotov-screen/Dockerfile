FROM ghcr.io/puppeteer/puppeteer:24.2.1

USER root
WORKDIR /app
ENV NODE_ENV=production \
    PUPPETEER_SKIP_DOWNLOAD=true \
    PORT=10000

COPY package.json ./
RUN npm install --omit=dev --ignore-scripts
COPY server.js ./
COPY public ./public
RUN chown -R pptruser:pptruser /app

USER pptruser
EXPOSE 10000
CMD ["node", "server.js"]
