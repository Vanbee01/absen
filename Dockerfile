FROM node:22-bookworm-slim

WORKDIR /app

ENV PORT=3000

# This repository does not commit a package-lock.json.
COPY package.json ./
RUN npm install --include=dev --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production

EXPOSE 3000
CMD ["npm", "start"]
