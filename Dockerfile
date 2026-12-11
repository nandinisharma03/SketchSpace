# ---------- Stage 1: build the React client ----------
FROM node:20-alpine AS client-build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm install
COPY client/ ./
RUN npm run build

# ---------- Stage 2: small runtime image ----------
FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app

# Only production dependencies of the server
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

# Server code + the built frontend (no source, no dev tools)
COPY server.js ./
COPY config ./config
COPY middleware ./middleware
COPY models ./models
COPY routes ./routes
COPY --from=client-build /app/client/dist ./client/dist

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
