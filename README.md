# Dialgarden

A hands-on Web Audio groovebox for writing patterns, mixing tracks and exporting music.

[Open the live demo](https://jamesarslan.com/fun/dialgarden/) · [Feature guide](FEATURES.md) · [MITNC-1.0 license](LICENSE)

![Dialgarden running with example data](docs/preview.webp)

## Try it

The live demo needs no account. Changes stay in this browser under the demo site's origin. Use sample data on shared machines. For a private workspace with a persistent database, run your own copy.

## Self-host with Docker

```sh
git clone https://github.com/jamesarslan/dialgarden.git
cd dialgarden
docker compose up --build -d
```

Open [localhost:8313](http://localhost:8313/). Compose publishes only on loopback. `docker compose down` stops the app and retains the named database volume. Back up the volume while the service is stopped. Removing the volume deletes your workspace.

## Run from source

Use Node 24, npm, stable Rust (2024 edition) and a C toolchain for bundled SQLite.

```sh
npm ci
npm run build
cargo run --release --locked
```

Run from the checkout root so the server can find `dist/`. The database lives at `data/dialgarden.sqlite3`. Stop the server before copying the whole data directory for a consistent backup. The client stores a single versioned JSON workspace in SQLite. An atomic revision check rejects stale writes and offers a local recovery download. The server limits writes to 12 MiB. Keep a single editing session open for best results.

### Access from another device

This is a **single-owner** app. Anyone with access shares the same data. The default local setup trusts users of your computer. For private network access, put a TLS reverse proxy in front of the loopback port, preserve the Host header, set `APP_HOST` to the hostname without port, and set a long random `APP_PASSWORD`. Sign in as `owner`. Compose reads these from a local, untracked `.env` file. For a native build, set them in the shell. Use HTTPS for Basic authentication. Keep the database and backups private. Do not expose the container port or an unauthenticated service to the internet.

## Development

```sh
npm run dev
npm test
npm run build
cargo test --locked
```

Vite and any static host use browser storage. The Rust server injects a marker into the built HTML to enable the same-origin SQLite API. You can serve `dist/` under a subdirectory, including GitHub Pages, without configuring an API. Keep the trailing slash on directory URLs. A static demo and a self-hosted copy have independent storage.

## License

MITNC-1.0 © 2026 James Arslan. Third-party dependencies and bundled fonts retain their respective licenses.
