FROM oven/bun:1

WORKDIR /app

ENV PORT=3000

# Use the committed Bun lockfile so Railway installs the exact tested dependency graph.
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

ENV NODE_ENV=production

EXPOSE 3000
CMD ["bun", "run", "server.ts"]
