# Avisos de las imágenes de Docker

Cada versión publicada adjunta estos avisos en `avisos-amd64.tar.gz` y `avisos-arm64.tar.gz`.

## Imagen principal

La construcción reúne en `/app/avisos/` las licencias de los componentes incluidos.

| Archivo | Contenido |
| --- | --- |
| `npm.json`, `npm.txt` | Paquetes de npm, sus licencias y los textos de sus avisos |
| `nativos.json` | Binarios de npm con su paquete, versión y repositorio |
| `debian.tsv`, `debian.json` | Paquetes de Debian y el enlace a su código fuente en Debian Snapshot |
| `runtime.txt` | Versiones de Node.js y FFmpeg |
| `Node-LICENSE.txt`, `FFmpeg-copyright.txt` | Licencias de Node.js y FFmpeg |

`terceros.json` contiene los avisos que no vienen dentro de los paquetes, con su procedencia.

La construcción se detiene si un paquete declara una licencia que no está en la lista de `avisos.mjs` o si no trae su aviso. La comprobación se prueba con:

```bash
node --test docker/avisos.test.mjs
```

## Imagen de CloudStream

Los avisos están en `/avisos/`.

| Archivo | Contenido |
| --- | --- |
| `bibliotecas.tsv` | Bibliotecas de Java con su versión, licencia y repositorio |
| `textos.txt`, `licencias/` | Textos de las licencias y avisos de las bibliotecas |
| `alpine.tsv` | Paquetes de Alpine, su licencia y la receta exacta con el origen del código |
| `java.txt` | Versión de Eclipse Temurin y su código. Sus avisos están en `/opt/java/openjdk/legal` |

La construcción se detiene si una biblioteca no declara licencia.

## Código fuente

| Componente | Dónde obtenerlo |
| --- | --- |
| AIONexus | Este repositorio, en la etiqueta de la versión |
| Node.js | Dirección indicada en `runtime.txt` |
| FFmpeg y demás paquetes de Debian | Enlace de cada versión en `debian.json` |
| libvips y sus bibliotecas | Versiones y direcciones en `npm.txt`, apartado `@img/sharp-libvips` |
| CloudStream, NiceHttp y NewPipeExtractor | Repositorio y versión en `bibliotecas.tsv` |
| Paquetes de Alpine | Receta indicada en `alpine.tsv` |

La redistribución de las imágenes está sujeta a la licencia de cada componente, incluida la entrega del código fuente cuando corresponda.
