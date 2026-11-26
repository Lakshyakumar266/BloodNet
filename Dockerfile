FROM node:22-bookworm-slim AS app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PNPM_HOME="/pnpm" \
    PATH="/pnpm:$PATH"

RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 \
      python3-venv \
      python3-pip \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@12.23.0 --activate

WORKDIR /app

COPY apps/ml/requirements.txt ./apps/ml/requirements.txt
RUN python3 -m venv /app/apps/ml/.venv \
    && /app/apps/ml/.venv/bin/pip install --no-cache-dir -r apps/ml/requirements.txt

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps/server/package.json ./apps/server/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY apps/worker/package.json ./apps/worker/package.json
COPY packages/api-client/package.json ./packages/api-client/package.json
COPY packages/config/package.json ./packages/config/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/llm/package.json ./packages/llm/package.json
COPY packages/types/package.json ./packages/types/package.json
COPY packages/ui/package.json ./packages/ui/package.json
COPY packages/validators/package.json ./packages/validators/package.json

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm build

ENV NODE_ENV=production \
    SERVER_HOST=0.0.0.0 \
    SERVE_STATIC_WEB=true

EXPOSE 4000

CMD ["node", "scripts/railway/start-all.mjs"]
