# Imagen de producción de AIONexus: Node 24 + ffmpeg/ffprobe (sondeo de archivos) y el código adentro.
# Construir desde la raíz:  docker build -t aionexus:<versión> -f docker/Dockerfile .
# Los datos van en un volumen montado en /app/data (AIONEXUS_DATA); nunca dentro de la imagen.
FROM mirror.gcr.io/library/node:24.24.0-bookworm@sha256:94e2ee3f505eff24c7ce2b866a6df9285f9652c42c9beefd1070ec3effc13e1f AS construir
WORKDIR /app
COPY . .
# El núcleo de streams se compila aquí: `dist/` no está en Git.
# Se quitan los ejemplos, pruebas y mediciones que algunos paquetes publican: no se usan y no traen licencia.
# Los archivos de la aplicación deben ser legibles por el usuario 1001.
RUN npx -y pnpm@11.28.13 install --frozen-lockfile \
  && node_modules/.bin/tsc -p vendor/aiostreams-core \
  && test -f vendor/aiostreams-core/dist/index.js \
  && cd node_modules/.pnpm \
  && rm -rf @fastify+deepmerge@*/node_modules/@fastify/deepmerge/benchmark fast-uri@*/node_modules/fast-uri/benchmark \
       github-from-package@*/node_modules/github-from-package/example pino@*/node_modules/pino/test \
       secure-json-parse@*/node_modules/secure-json-parse/benchmarks \
  && chmod -R a+rX /app

# Solo Node, FFmpeg y la aplicación: sin npm ni herramientas de compilación.
FROM mirror.gcr.io/library/debian:bookworm-20261218-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg fonts-dejavu-core libstdc++6 tzdata && rm -rf /var/lib/apt/lists/*
COPY --from=construir /usr/local/bin/node /usr/local/bin/node
COPY --from=construir /usr/local/LICENSE /usr/local/LICENSE
WORKDIR /app
COPY --from=construir /app /app
RUN node docker/avisos.mjs \
  && install -d -o 1001 -g 1001 -m 0700 /app/data /app/data/aiometadata-cache \
  && mkdir -p /app/addon && ln -s /app/data/aiometadata-cache /app/addon/data
# AIOMetadata guarda sus tablas de ids en ./addon/data: va al volumen de datos (sobrevive a cada despliegue).
ENV NODE_ENV=production HOME=/tmp AIONEXUS_DATA=/app/data PORT=3000
USER 1001:1001
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD node -e "fetch('http://127.0.0.1:3000/salud').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# tsx pasa SIGTERM al proceso de Node: el servidor cierra sus bases ordenadamente (packages/sqlite).
CMD ["node_modules/.bin/tsx", "apps/core/src/servidor.ts"]
