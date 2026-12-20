FROM node:24-alpine

WORKDIR /app

COPY package.json ./
COPY server.mjs db.mjs security.mjs constants.mjs views.mjs portal-views.mjs ./
COPY public ./public
COPY scripts ./scripts

ENV NODE_ENV=production
ENV PORT=8787

EXPOSE 8787

CMD ["node", "server.mjs"]
