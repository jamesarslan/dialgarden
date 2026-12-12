FROM node:24-bookworm-slim AS ui
WORKDIR /work
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY . .
RUN npm run build

FROM rust:1-bookworm AS backend
WORKDIR /work
COPY Cargo.toml Cargo.lock ./
COPY server/ ./server/
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app/data && chown 10001:10001 /app/data
WORKDIR /app
COPY --from=ui /work/dist ./dist
COPY --from=backend /work/target/release/dialgarden /app/server
USER 10001:10001
ENV BIND=0.0.0.0:8313
EXPOSE 8313
CMD ["/app/server"]
