// SPDX-License-Identifier: GPL-3.0-or-later
package nexus

import com.fasterxml.jackson.databind.JsonNode
import com.lagradost.cloudstream3.*
import com.lagradost.cloudstream3.utils.ExtractorLinkType
import com.lagradost.cloudstream3.utils.Qualities
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import java.io.*
import java.nio.file.Files
import java.text.Normalizer
import java.util.Base64
import java.util.concurrent.*
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

private fun conectar(c: Canal) {
    val pendientes = ConcurrentHashMap<Int, CompletableFuture<JsonNode>>()
    val numero = AtomicInteger()
    thread(isDaemon = true) {
        try { while (true) c.objeto().let { pendientes.remove(it["n"].asInt())?.complete(it) } }
        catch (e: Exception) { pendientes.values.forEach { it.completeExceptionally(IOException("Canal cerrado")) } }
    }
    app.baseClient = app.baseClient.newBuilder().addInterceptor { chain ->
        val r = chain.request()
        val datos = Buffer().also { r.body?.writeTo(it) }
        val n = numero.incrementAndGet()
        val espera = CompletableFuture<JsonNode>().also { pendientes[n] = it }
        c.responder(mapOf("n" to n, "peticion" to r.url.toString(), "metodo" to r.method,
            "cab" to r.headers.toMap(), "datos" to datos.readByteArray()))
        val res = try { espera.get(15, TimeUnit.SECONDS) } catch (e: Exception) { throw IOException("Sin respuesta") }
        finally { pendientes.remove(n) }
        val b = okhttp3.Response.Builder().protocol(okhttp3.Protocol.HTTP_1_1)
            .request(r.newBuilder().url(res["url"].asText()).build())
            .code(res["estado"].asInt()).message("HTTP")
        res["cab"].fields().forEach { b.header(it.key, it.value.asText()) }
        b.body(Base64.getDecoder().decode(res["datos"].asText()).toResponseBody()).build()
    }.build()
}

private fun normal(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD)
    .replace(Regex("\\p{M}"), "").replace(Regex("[^\\p{L}\\d]"), "")
private val fecha = Regex("""\s*\((\d{4})\)\s*$""")
private val etiqueta = Regex("""\s*[\[(][^\])]*[\])]\s*$""")
/** Título sin año ni etiquetas finales como [LAT/SUB]. */
private fun limpio(s: String): String { var x = s; while (true) { val y = x.replace(etiqueta, ""); if (y == x || y.isBlank()) return x.trim(); x = y } }
private fun SearchResponse.anio() = when (this) {
    is MovieSearchResponse -> year
    is TvSeriesSearchResponse -> year
    is AnimeSearchResponse -> year
    else -> null
} ?: fecha.find(name)?.groupValues?.get(1)?.toIntOrNull()

private fun ficha(r: SearchResponse) = mapOf(
    "nombre" to r.name.replace(fecha, "").take(200), "anio" to r.anio(), "tipo" to r.type?.name
)

/** Por páginas: si el plugin solo define la búsqueda simple, la biblioteca recurre a ella. */
private suspend fun encontrar(api: MainAPI, q: String) = api.search(q, 1)?.items.orEmpty()

private suspend fun fuentes(api: MainAPI, q: JsonNode): List<Any> {
    val titulos = (q["titulos"]?.map { it.asText() } ?: listOf(q["titulo"].asText())).filter { it.isNotBlank() }.distinctBy(::normal).take(4)
    val anio = q.path("anio").asInt()
    val t = q.path("temporada").asInt()
    val e = q.path("episodio").asInt()
    require(titulos.isNotEmpty() && anio > 0 && (t == 0 && e == 0 || t > 0 && e > 0))
    val claves = titulos.map(::normal).toSet()
    fun cerca(x: Int?) = x == null || kotlin.math.abs(x - anio) <= 1
    var error: Throwable? = null
    var ficha: SearchResponse? = null
    for (titulo in titulos) {
        val mismos = runCatching { encontrar(api, titulo) }.onFailure { error = it }.getOrDefault(emptyList())
            .filter { normal(limpio(it.name)) in claves && cerca(it.anio()) }.distinctBy { it.url }
        // Hay sitios que marcan todo como película al buscar: el tipo solo desempata y la ficha lo confirma al abrirla.
        val iguales = mismos.filter { it.type == null || (it.type in setOf(TvType.Movie, TvType.AnimeMovie, TvType.Documentary)) == (e == 0) || it.type in setOf(TvType.Anime, TvType.OVA) }
            .ifEmpty { mismos }
        // Con el año exacto basta uno; sin año, dos iguales son una duda y no se elige.
        ficha = iguales.singleOrNull { it.anio() == anio } ?: iguales.singleOrNull()
        if (ficha != null) break
    }
    if (ficha == null) { error?.let { throw it }; return emptyList() }
    val carga = api.load(ficha.url) ?: return emptyList()
    // En las series el año del sitio puede ser el de otra temporada.
    if (e == 0 && !cerca(carga.year)) return emptyList()
    fun episodio(lista: List<Episode>) = lista.filter { (it.season ?: 1) == t && it.episode == e }.distinctBy { it.data }.singleOrNull()?.data
    val pistas = when (carga) {
        is MovieLoadResponse -> if (e == 0) listOf(carga.dataUrl to "") else emptyList()
        is TvSeriesLoadResponse -> listOfNotNull(episodio(carga.episodes)?.let { it to "" })
        is AnimeLoadResponse -> carga.episodes.mapNotNull { (k, v) -> episodio(v)?.let { it to k.name } }
        else -> emptyList()
    }
    val enlaces = java.util.Collections.synchronizedList(mutableListOf<Any>())
    // Lo ya encontrado se entrega aunque un servidor falle o tarde.
    withTimeoutOrNull(18000) {
        for ((dato, pista) in pistas) {
            runCatching { api.loadLinks(dato, false, {}, { link ->
                if (enlaces.size < 48 && link.url.length < 16384 && link.url.matches(Regex("^(https?://|magnet:\\?).+"))) {
                    enlaces.add(mapOf("nombre" to link.name.take(140), "servidor" to link.source.take(100),
                        "url" to link.url, "res" to link.quality.takeIf { it != Qualities.Unknown.value }, "pista" to pista, "idioma" to api.lang,
                        "titulo" to ficha.name.take(200), "hls" to (link.type == ExtractorLinkType.M3U8),
                        "cab" to (link.headers + if (link.referer.isBlank()) emptyMap() else mapOf("Referer" to link.referer))))
                }
            }) }.onFailure { if (it is kotlinx.coroutines.CancellationException) throw it; error = it }
        }
    }
    if (enlaces.isEmpty()) error?.let { throw it }
    return enlaces.toList()
}

suspend fun operar(api: MainAPI, q: JsonNode): Any = when (q["accion"].asText()) {
    "listas" -> api.mainPage.take(100).map { it.name.take(200) }
    "buscar" -> encontrar(api, q["q"].asText()).take(100).map(::ficha)
    "lista" -> {
        val lista = api.mainPage.first { it.name == q["nombre"].asText() }
        val pagina = q.path("pagina").asInt(1).coerceIn(1, 500)
        api.getMainPage(pagina, MainPageRequest(lista.name, lista.data, lista.horizontalImages))
            ?.items.orEmpty().flatMap { it.list }.take(100).map(::ficha)
    }
    "fuentes" -> fuentes(api, q)
    else -> error("Operación inválida")
}

fun procesar() {
    val c = Canal(System.`in`, System.out)
    System.setOut(PrintStream(OutputStream.nullOutputStream()))
    val datos = c.recibir(MAX_PLUGIN)
    val q = c.objeto()
    val archivo = Files.createTempFile("entrada", ".cs3").toFile()
    try {
        archivo.writeBytes(datos)
        conectar(c)
        val api = cargar(archivo)
        c.responder(mapOf("resultado" to runBlocking { operar(api, q) }))
    } catch (e: Throwable) {
        val razon = when {
            e is LinkageError || e is ClassNotFoundException -> "clase"
            e is UnsupportedOperationException -> "recursos"
            else -> "ejecucion"
        }
        c.responder(mapOf("error" to razon, "detalle" to e.javaClass.simpleName))
    } finally { archivo.delete() }
}
