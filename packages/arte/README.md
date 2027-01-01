# Arte en AIONexus

El núcleo genera los pósters con diseño `layout=pill` usando TypeScript, Sharp y Canvas en Node 24. La URL del perfil y el nombre «Arte de pósters» en Fuentes se conservan. La cabecera de respuesta `X-Arte-Motor` permite distinguir qué motor atendió cada póster.

| ARTE_MOTOR | Comportamiento |
|---|---|
| auto (predeterminado) | Usa TypeScript para pill. Si falla o se solicita otro diseño, usa el servicio indicado por ARTE_URL cuando existe. |
| ts | Usa exclusivamente TypeScript. Omite la reescritura de diseños sin soporte. |
| python | Delega los pósters al servicio ARTE_URL. Mantiene las miniaturas originales. |

El perfil en blanco conserva las imágenes de origen. El parámetro `rank` acepta puestos 1 a 25. La pestaña del catálogo tiene prioridad sobre la cabecera de tendencias diarias y las distinciones. El tamaño de composición es 500 × 750 y `ow` reduce la entrega hasta un mínimo de 64 px de ancho. Los perfiles de prueba usan 300 × 450.

## Datos y límites

- Las fichas e imágenes se resuelven con el cliente TMDB de `@aionexus/metadatos`. Se prefiere arte sin texto, con logo del idioma y región del perfil. `textless=true` omite el logo superpuesto.
- Para notas ponderadas se usa la credencial cifrada `mdblist` del perfil o MDBLIST_API_KEY con los pesos de películas y series. Si falta el proveedor se usa la nota de TMDB. Las palabras clave de MDBList alimentan las distinciones de festivales, culto y premios.
- El sello usa el primer idioma del perfil. En latino usa los datos de disponibilidad de la extensión, si hay una. Para los demás idiomas usa el código de salida de la tabla compartida y las pistas verificadas por Reproducción en las últimas seis horas. Solo conserva la marca en memoria por perfil, idioma e ID de vídeo (hasta 10 000 entradas). Sin evidencia, o con «Original», omite el sello. El audio tiene prioridad sobre subtítulos completos. Los forzados por sí solos no cuentan. En series, un episodio acredita disponibilidad parcial sin escudo global.
- Una extensión puede aportar los datos de disponibilidad por título y episodio. `lat=0` desactiva los indicadores. En episodios se reescriben únicamente miniaturas de image.tmdb.org. Si falta LAT se redirige a TMDB.
- Se limitan a cuatro las composiciones simultáneas. La memoria admite hasta 256 pósters, 128 fotogramas y 64 listas de tendencias. Un fallo de LAT o de reseñas reduce la vigencia del póster a dos minutos. La caché se vacía al reiniciar.
- El alcance es el diseño pill de AIONexus. Quedan fuera del motor nativo los otros diseños, el OCR de logos ambiguos, Fanart, la detección de disponibilidad en cines por región, las reglas personalizadas de reparto, dirección y estudio, los proveedores alternos de calidad y la persistencia de cachés de PostersPlus. Las opciones de pill aún sin implementar se ignoran. La administración se hace desde AIONexus.

## Verificación

Desde la raíz del repositorio, con las dependencias instaladas y la imagen de pruebas local, se puede ejecutar sin acceso a Internet.

```sh
docker run --rm --network none -u 1001:1001 -e HOME=/tmp -v "$PWD":/w -w /w/packages/arte aionexus-prueba:node24-ffmpeg sh -c 'npm run typecheck && npm test'
```

Las pruebas comparan por zonas el error absoluto medio de los canales RGB con imágenes sintéticas del fork en Pillow. Cubren pill, LAT, Top 25, Dolby, avance del doblaje, título de respaldo y miniaturas. Las tipografías y el suavizado tienen pequeñas diferencias. Para regenerar las referencias de manera deliberada con la imagen Python local del fork se ejecuta lo siguiente desde la raíz.

```sh
docker run --rm --network none -u 1001:1001 -e HOME=/tmp --entrypoint python -e PYTHONPATH=/app -v "$PWD/packages/arte/test/referencias:/out" -i postersplus:latest - < packages/arte/test/referencia.py
```

## Procedencia

Adaptación a TypeScript para AIONexus del 26 de diciembre de 2026, AGPL-3.0-only. El código de origen procede de UmbraProjects/PostersPlus, del fork ElfHosted (47defa82) y del fork Mangel-CC (afa17e7). Los datos de premios de TMDB en catalogo.json proceden de awards.py, separados por películas y series. Las prioridades y traducciones proceden de config.py y languages/es.json. Se adaptaron los algoritmos de pill_layout, still_badge, latbadge, tmdb, ratings, discovery y outsize. No se incluye la aplicación web original.

Inter y Arimo se cargan desde los paquetes de Expo Google Fonts. Los avisos y licencias OFL de las versiones instaladas están en [fonts/LICENSES](fonts/LICENSES).
