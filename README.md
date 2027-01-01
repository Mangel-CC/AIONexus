<p align="center"><img src="marca/AN-play-transparente.svg" alt="AIONexus" width="120"></p>

# AIONexus

Servidor multimedia autohospedado para clientes compatibles con Stremio, como Nuvio. Reúne en un solo addon los catálogos, las fichas, los pósters, las fuentes, los subtítulos y la televisión en vivo, y se administra desde un panel web.

## Características

- **Perfiles:** cada persona tiene su enlace, sus idiomas, sus catálogos y sus fuentes. Un perfil puede heredar los ajustes de otro.
- **Catálogos y fichas:** TMDB, TVDB, MyAnimeList, MDBList, Trakt y otros proveedores, con recomendaciones y filtro por idioma de audio.
- **Pósters y portadas:** calificaciones, distintivos y portadas de colecciones generados en el servidor.
- **Fuentes:** addons compatibles y servicios debrid, ordenados por idioma, calidad y tamaño, con recuperación de enlaces caídos.
- **Subtítulos y TV en vivo:** varios proveedores de subtítulos y listas M3U propias con guía de programación.
- **Plugins de CloudStream:** opcionales, desde los repos que se agreguen, con sus videos y catálogos.
- **Panel en español e inglés**, con cuentas, registro de actividad y estado de los servicios.

Un perfil nuevo ofrece búsquedas de películas y series. Puedes activar catálogos y agregar addons y listas de canales desde el panel.

## Instalación

Requisitos: Docker con Compose v2, Bash y OpenSSL.

```bash
git clone https://github.com/Mangel-CC/AIONexus.git
cd AIONexus
(
  set -eC
  umask 077
  {
    echo "SECRET_KEY=$(openssl rand -hex 32)"
    echo "PANEL_CLAVE=$(openssl rand -hex 20)"
    echo 'BASE_URL=http://localhost:3000'
  } > .env
)
docker compose up -d
```

Docker descarga la imagen publicada, para amd64 o arm64. `VERSION` fija una versión en `.env`; sin ella se usa la más reciente. Para construirla desde el código: `docker compose up -d --build`.

El panel queda en <http://localhost:3000/panel>, solo para el mismo equipo. El primer acceso crea la cuenta de administrador con la contraseña `PANEL_CLAVE` del archivo `.env`.

Para abrirlo desde otros equipos se recomienda HTTPS, como se explica a continuación. En una red doméstica de confianza también se puede usar sin cifrar en `http://IP-DEL-SERVIDOR:3000/panel`, con `ESCUCHA=0.0.0.0` y `BASE_URL=http://IP-DEL-SERVIDOR:3000` en `.env`. Sin HTTPS, la contraseña viaja sin cifrar.

### Acceso público con HTTPS

Los clientes de Stremio solo aceptan addons por HTTPS cuando no están en el mismo equipo. Con un dominio que apunte al servidor y los puertos 80 y 443 abiertos, el certificado se obtiene y renueva solo. En `.env`:

```bash
DOMINIO=aionexus.example.com
BASE_URL=https://aionexus.example.com
```

```bash
docker compose --profile https up -d
```

Si ya hay un proxy inverso, como Traefik, Nginx o Cloudflare Tunnel, basta con dirigirlo al puerto 3000 y definir `BASE_URL`. Un proxy en otro equipo necesita además `ESCUCHA`. Conviene que el proxy no guarde en sus registros las rutas `/p/`, porque contienen el enlace del perfil.

> [!IMPORTANT]
> `SECRET_KEY` cifra las credenciales guardadas. Si se pierde, no se pueden recuperar.

## Primeros pasos

1. **Ajustes:** zona horaria, formato de fecha y claves de los proveedores.
2. **Perfiles:** idioma de audio, de las fichas y de los subtítulos.
3. **Fuentes** y **Catálogos:** servicios, addons y listas. **Explorar addons** muestra el directorio de [Stremio Addons](https://stremio-addons.net) para buscarlos, configurarlos y agregarlos. En **Fuentes › Proxy** se elige qué addons, repos o plugins se piden por un proxy HTTP o SOCKS5.
4. **Instalación:** copiar el enlace del perfil y agregarlo como addon en el cliente. El enlace da acceso al perfil, por lo que debe mantenerse privado.

## Configuración

Las variables se definen en `.env` y se aplican con `docker compose up -d`.

| Variable | Descripción | Valor inicial |
| --- | --- | --- |
| `SECRET_KEY` | Clave de cifrado, 32 bytes en hexadecimal | Obligatoria |
| `PANEL_CLAVE` | Contraseña inicial del panel | Obligatoria |
| `BASE_URL` | Dirección con la que los clientes acceden al servidor | `http://localhost:3000` |
| `DOMINIO` | Dominio para el HTTPS automático | Vacío |
| `PUERTO` | Puerto del servidor | `3000` |
| `ESCUCHA` | Dirección del equipo en la que se publica el puerto | `127.0.0.1` |
| `ZONA_HORARIA` | Zona horaria | `UTC` |
| `AIONEXUS_FORMATO_FECHA` | Formato de fecha | `es` |
| `AIONEXUS_REGION` | Código de país, por ejemplo `FR` | Según el primer perfil |
| `AIONEXUS_PREPARAR_ANIME` | `1` descarga las tablas de anime al arrancar | `0` |
| `AIONEXUS_AUDIO_URLS` | Servicios que informan el idioma de audio | Vacío |
| `CLOUDSTREAM_URL` | Dirección del servicio de plugins de CloudStream | Vacío |
| `CLOUDSTREAM_TOKEN` | Clave compartida con ese servicio | Vacío |
| `TRADUCTOR_URL` | API de traducción compatible con OpenAI | `https://api.kilo.ai/api/gateway` |
| `TRADUCTOR_MODELO` | Modelo de traducción | `kilo-auto/free` |
| `TRADUCTOR_CLAVE` | Clave del servicio de traducción | Vacío |
| `MDSTRM_CLIENT_ID` | Identificador para señales de Mediastream | Vacío |
| `AIONEXUS_CODIGO_URL` | Dirección del código fuente que muestra el panel | Este repositorio |

### Plugins de CloudStream

Los plugins se ejecutan en un servicio aparte, sin acceso directo a la red ni a los datos de AIONexus. Para activarlo por primera vez, ejecuta estos comandos desde la carpeta del proyecto. Si ya definiste las dos variables en `.env`, conserva sus valores y ejecuta solo el comando de Docker.

```bash
(
  set -e
  token=$(openssl rand -hex 32)
  printf '\nCLOUDSTREAM_URL=http://cloudstream:8080\nCLOUDSTREAM_TOKEN=%s\n' "$token" >> .env
)
docker compose --profile cloudstream up -d
```

En **Fuentes › CloudStream** se agrega el enlace de un repo y se eligen sus plugins. No se incluye ningún repo. Los plugins que necesitan una pantalla o recursos de Android aparecen como no compatibles.

El video pasa por el servidor, porque muchos enlaces solo funcionan desde la dirección que los pidió.

### Filtro por idioma de audio

Limita los catálogos a los títulos disponibles en el idioma de audio del perfil. Requiere un servicio que informe el audio de cada título, declarado por idioma:

```bash
AIONEXUS_AUDIO_URLS='{"French":"https://example.org/audio"}'
```

El servicio recibe por POST identificadores de TMDB, con `type` igual a `movie` o `tv`:

```json
{ "type": "movie", "ids": ["12", "34"], "language": "fr-FR" }
```

y responde qué títulos tienen ese audio:

```json
{ "audio": { "12": true, "34": false } }
```

Los idiomas admitidos están en [`packages/modelo/src/idiomas.ts`](packages/modelo/src/idiomas.ts). El filtro mantiene el anime, los estrenos de los últimos 30 días y los títulos originales en ese idioma.

### Traducción de descripciones

Cuando una ficha no tiene descripción en el idioma del perfil, AIONexus busca una variante regional en TMDB. La opción **Traducir descripciones en inglés**, desactivada por defecto, envía el texto en inglés al servicio de `TRADUCTOR_URL`.

## Respaldo

Los datos están en el volumen `datos`. Las credenciales van cifradas, pero los nombres de los perfiles, la actividad y las sesiones no: el respaldo es privado. El archivo `.env` contiene la clave de cifrado y se guarda en otro lugar.

```bash
umask 077
docker compose stop
docker compose run --rm --no-deps -T aionexus tar -C /app/data -czf - . > "respaldo-$(date +%Y%m%d).tgz"
docker compose start
```

## Actualización

```bash
git pull
docker compose pull
docker compose up -d
```

`docker compose down -v` elimina los datos.

## Licencia

[GNU AGPL v3](LICENSE). Quien ofrezca una versión modificada como servicio debe dar acceso a su código; `AIONEXUS_CODIGO_URL` cambia el enlace **Código fuente** del panel.

AIONexus incorpora código de [AIOStreams](https://github.com/Viren070/AIOStreams), [AIOMetadata](https://github.com/cedya77/aiometadata), [PostersPlus](https://github.com/UmbraProjects/PostersPlus) y otros proyectos. Los créditos completos están en [NOTICE](NOTICE), y los avisos de la imagen de Docker, en [docker/AVISOS.md](docker/AVISOS.md).

AIONexus no aloja ni distribuye contenido.
