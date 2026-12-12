FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir /data && chown node:node /data
COPY public ./public
COPY server.js weekly.js coingecko.js profile.js social.js wallet-standard.LICENSE ./
ENV HOST=0.0.0.0 PORT=4173 PROFILE_DB=/data/profiles.sqlite
USER node
EXPOSE 4173
CMD ["node","server.js"]
