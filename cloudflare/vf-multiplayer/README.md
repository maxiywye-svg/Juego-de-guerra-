# Vanguard Field — Servidor Multijugador (Rust + Cloudflare Workers Free Tier)

Servidor autoritativo de baja latencia compilado de Rust puro (`rust/vf-mp-core`) a WebAssembly (`src/vf_mp_server.wasm`, ~30 KB) y ejecutado sobre Cloudflare Workers con **SQLite-backed Durable Objects** y **WebSocket Hibernation API**.

## Por qué entra en el plan gratuito de Cloudflare
- **Binario compacto (15 Hz)**:
  - `C2S_STATE`: 19 bytes (coordenadas `i16` en cm, ángulos `i16` en mrad).
  - `S2C_SNAPSHOT`: `6 + 17 * jugadores` bytes (ej. 142 bytes para sala llena de 8).
- **Facturación 20:1 de WebSocket**: en Durable Objects cada 20 mensajes entrantes cuentan como 1 request facturado, y los mensajes salientes son gratuitos.
- **Sin `setInterval` ni timers persistentes**: el servidor calcula los ticks de 15 Hz en Rust aprovechando el flujo de paquetes entrantes (`mp_tick`), y usa **WebSocket Hibernation API** para dormir la sala entre partidas o momentos inactivos.
- **SQLite Durable Objects (`new_sqlite_classes`)**: compatible con el plan gratuito de Cloudflare Workers (100 000 requests/día). Solo se persiste el estado binario (`~174 bytes`) al conectar, desconectar o hibernar, evitando escrituras por tick.
- **Rust puro sin crates externos**: arranque en frío prácticamente instantáneo y muy por debajo de los límites de memoria (128 MB) y CPU por request (10 ms).

## Endpoints
- `GET /health` — Estado del servidor (`rust-wasm`, `freeTierOptimized: true`).
- `GET /rooms/:code` — Cantidad de jugadores y parámetros de la sala.
- `GET /ws/:code?mode=tdm|ffa&map=0..10` — Upgrade WebSocket binario por sala (`[A-Z0-9_-]{2,16}`).

## Anti-cheat autoritativo en Rust (`anticheat.rs`)
- **Rate limit (token bucket)**: máximo 24 paquetes/s sostenidos (ráfaga de 30).
- **Validación de movimiento**: limita saltos horizontales por `dt` y fuerza los límites exactos de los 11 mapas (`maps.rs`).
- **Daño autoritativo**: nunca confía en el daño enviado por el cliente; valida cadencia por arma, distancia real en el servidor y ráfagas de escopeta.

## Compilar y probar localmente
```bash
# Tests unitarios en Rust
cargo test --manifest-path rust/vf-mp-core/Cargo.toml

# Compilar WASM para Cloudflare
cargo build --manifest-path rust/vf-mp-core/Cargo.toml --target wasm32-unknown-unknown --release
cp rust/vf-mp-core/target/wasm32-unknown-unknown/release/vf_mp_core.wasm cloudflare/vf-multiplayer/src/vf_mp_server.wasm

# Test de integración completo en Node.js
node cloudflare/vf-multiplayer/test_wasm_server.mjs
```

## Desplegar en Cloudflare (cuando conectes el plugin)
```bash
cd cloudflare/vf-multiplayer
npx wrangler deploy
```
Luego se configura `MP_DEFAULT_ENDPOINT` en `src-ts/net_mp.ts` con la URL `wss://<tu-worker>.workers.dev` y se habilita el botón en el cliente.
