FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /srv
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/db.js server/server.js server/cli.js ./
# only the app itself goes in: no .env, no git history
COPY index.html config.js merge.js parser.js chords.js batucada.js scan.js projeto.js sw.js pdf.min.js pdf.worker.min.js manifest.webmanifest icon-180.png icon-512.png app/
COPY data app/data
COPY ocr app/ocr
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
