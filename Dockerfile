FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY db db
COPY scripts scripts
COPY src src
USER node
EXPOSE 8787
CMD ["node", "src/server/node.ts"]
