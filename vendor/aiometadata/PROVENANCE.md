# Procedencia: AIOMetadata (backend extraído)

- Origen: https://github.com/cedya77/aiometadata — **v4.3.2** (`f321aa76`), fusionado con el fork derivado de la versión anterior (base 4.2.3 `0ac5b0b4` + cambios locales). Solo `addon/` (servidor); se excluye la interfaz `configure/`.
- Licencia del núcleo: **AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking** (ver `LICENSING.md`, `NOTICE`). Dentro de AIONexus se usa bajo AGPL-3.0. Autor: cedya77 y colaboradores.
- **Se quitaron los 273 archivos FSL-1.1-ALv2**. No se distribuyen.
- Marca: no usar el nombre ni el logo de AIOMetadata (`TRADEMARKS.md`).

## Cambios propios (AIONexus)

| Fecha | Archivo | Cambio |
|---|---|---|
| 2026-12-26 | `addon/lib/jellyfin/{viewer,bulkMarks,collections,views,profiles}.ts`, `addon/lib/playSources.ts` | Reemplazos propios mínimos de módulos FSL que `getManifest` carga al iniciar (seguimiento de Jellyfin, no se usa) |
| 2026-12-26 | `addon/utils/socksProxy.ts`, `addon/lib/tmdbSeriesRuntime.ts`, `addon/utils/titleMatch.ts` | Reemplazos propios de módulos FSL (`titleMatch` toma funciones GPL-3.0-only de v3.9.0) |
| 2026-12-26 | `addon/lib/database.ts`, envío JSON sin pool/gzip | Sin dependencias FSL |
| 2026-12-26 | `addon/lib/trackers.ts` | Registro vacío propio (AGPL-3.0-only): sin listas de trackers por ahora |
| 2026-12-27 | `addon/lib/getTmdb.ts` (`makeTmdbRequest`) | Consulta primero el almacén permanente de TMDB de AIONexus (`globalThis.__aionexusAlmacenTmdb`) y guarda ahí lo nuevo |
| 2026-12-26 | `addon/lib/redisClient.ts` | `REDIS_URL=memory` → `ioredis-mock` con `HSETEX`/`HTTL` aproximados |
| 2026-12-29 | `addon/index.ts`, catálogos, manifiesto, recomendaciones y temporadas | Filtros, fuentes, zona horaria y región configurables |
| 2026-12-29 | `addon/lib/nuvio.ts` | Destino y credencial configurados por el administrador |
| 2027-01-01 | `addon/lib/imdb.ts`, `addon/lib/htmlSelect.ts` | Lectura de HTML con `htmlparser2` y `css-select` en lugar de `cheerio` |

## Código GPL-3.0-only

Estos cuatro archivos incorporan código de cedya77 y colaboradores publicado
en [AIOMetadata v3.9.0](https://github.com/cedya77/aiometadata/tree/9f462c00)
bajo [GPL-3.0-only](LICENSES/GPL-3.0.txt). Las rutas se indican desde la raíz
de cada copia del servidor.

| Archivo en AIONexus | Origen en la revisión `9f462c00` | Adaptación |
|---|---|---|
| `addon/lib/catalogKeyArgs.ts` | `addon/lib/catalogKeyArgs.ts` | Copia con aviso de procedencia |
| `addon/lib/collectionBuilder/homeOrder.ts` | `addon/lib/collectionBuilder/homeOrder.ts` | Copia con aviso de procedencia |
| `addon/lib/collectionBuilder/mergeModes.ts` | `addon/lib/collectionBuilder/mergeModes.ts` | Copia con aviso de procedencia |
| `addon/utils/titleMatch.ts` | `addon/utils/recommendations/rank.ts` | Funciones de comparación de títulos con la función local `matchTitle` |

- 2026-12-30. El manifiesto solo incluye identificación de distribución si se configuran juntos ``ADDON_ISSUER`` y ``ADDON_SIGNATURE``.
- 2026-12-30. Ficha: si el logo de TVDB está en otro alfabeto y TMDB tiene uno legible, se usa el de TMDB (`conLogoLegible`).

- 2026-12-30. Adaptadores de AIONexus en id-mapper, anime-list-mapper, id-mappings, fillerData y animeAiringSchedule para cargar copias locales validadas con un único planificador externo.
