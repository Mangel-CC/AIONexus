# Procedencia: AIOStreams core

- Origen: https://github.com/Viren070/AIOStreams — `packages/core`, versión **v2.39.3**, commit `8b3ca2af`.
- Licencia: **AGPL-3.0-only** (ver `licenses/AGPL-3.0.txt`). Autor: Viren070 y colaboradores.
- Copiado el 2026-12-26. Parche heredado: `patches/stremthru.patch` (dependencia `stremthru`).
- Cambios propios:
  - 2026-12-29, `src/utils/http/dispatcher.ts`: conversión de tipo (sin efecto al ejecutar) para poder compilar con las versiones del lockfile.
- Toda modificación debe listarse aquí con fecha y motivo.

- 2026-12-30. Los enlaces de registro en TorBox y Seedr omiten los parámetros de recomendación.
- 2026-12-30, `src/main/setup.ts`: los addons propios (`/interno/`) no cuentan como consultarse a sí mismo, aunque `BASE_URL` sea 127.0.0.1.

- 2026-12-30. AIONexus puede inyectar su renovación de archivos de anime en el planificador del core. Con ella, el índice distingue reemplazos por fecha y tamaño y conserva la caché si falla la lectura.
