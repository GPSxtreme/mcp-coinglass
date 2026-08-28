FROM node:22-slim AS build

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.19.0 --activate

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
RUN pnpm run build
RUN pnpm prune --prod --ignore-scripts

FROM node:22-slim AS runtime

ENV NODE_ENV=production
ENV MCP_TRANSPORT=httpStream
ENV MCP_HTTP_ENDPOINT=/mcp
ENV MCP_STATELESS=false
ENV HOST=0.0.0.0
ENV PORT=3000

WORKDIR /app

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

EXPOSE 3000

CMD ["node", "dist/index.js"]
