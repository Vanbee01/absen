FROM oven/bun:1 AS build

WORKDIR /app

ENV PORT=3000

# Resolve dependencies reproducibly from the committed Bun lockfile.
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# Keep the runtime on Node so the existing Railway npm start command is available.
FROM node:22-bookworm-slim AS runtime

WORKDIR /app

ENV PORT=3000
ENV NODE_ENV=production

COPY --from=build /app /app

EXPOSE 3000
CMD ["npm", "start"]
