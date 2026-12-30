FROM node:20-alpine AS builder
WORKDIR /app

ARG VITE_GAME_SERVER_URL=ws://localhost:2567
ARG VITE_API_BASE_URL=http://localhost:2567
ENV VITE_GAME_SERVER_URL=$VITE_GAME_SERVER_URL
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

COPY package.json package-lock.json tsconfig.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/client/package.json ./apps/client/

RUN npm ci --workspace @shuttlepulse/shared --workspace @shuttlepulse/client

COPY packages/shared ./packages/shared
COPY apps/client ./apps/client

RUN npm run build:shared && npm run build:client

FROM nginx:1.27-alpine AS runner
COPY apps/client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/client/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
