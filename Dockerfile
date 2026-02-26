# ---- Stage 1: Build ----
FROM node:20-slim AS builder

WORKDIR /app

# Copy dependency files first for better caching
COPY package.json package-lock.json ./

# 'npm ci' is faster and more reliable in Docker than 'npm install'
RUN npm ci

# Copy the rest of the source code
COPY tsconfig.json ./
COPY src ./src

# Compile TypeScript to JavaScript
RUN npm run build

# Remove development dependencies to keep the image small
RUN npm prune --production

# ---- Stage 2: Production ----
FROM node:20-slim

# Install FFmpeg for transcoding
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy compiled JS and production node_modules from the builder stage
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./

# Start the worker
CMD ["node", "dist/index.js"]