// SPDX-License-Identifier: GPL-3.0-or-later
package nexus

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import com.sun.net.httpserver.*
import java.io.File
import java.net.*
import java.nio.channels.SocketChannel
import java.nio.file.*
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.*
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.system.exitProcess

private val identificador = Regex("[a-zA-Z0-9_-]{1,80}")
private val registrar = System.getenv("CLOUDSTREAM_REGISTRO") == "1"
/** Solo dominios y estados: las direcciones completas pueden llevar claves temporales. */
private fun registro(texto: String) { if (registrar) println(texto) }
class Incompatible(val motivo: String): Exception()
fun comprobarHash(b: ByteArray, esperado: String?) {
    if (esperado == null) return
    val hash = esperado.removePrefix("sha256-")
    val real = MessageDigest.getInstance("SHA-256").digest(b)
    require(hash.equals(java.util.HexFormat.of().formatHex(real), true) ||
        hash.trimEnd('=') == Base64.getEncoder().withoutPadding().encodeToString(real) ||
        hash.trimEnd('=') == Base64.getUrlEncoder().withoutPadding().encodeToString(real))
}

fun invocar(archivo: ByteArray, orden: JsonNode, proxy: String?, ruta: Path = canal): JsonNode {
    return SocketChannel.open(UnixDomainSocketAddress.of(ruta)).use { socket ->
        limitado(socket) {
            val c = Canal(socket)
            c.enviar(archivo)
            c.responder(orden)
            val bloqueado = AtomicBoolean()
            val turnos = Semaphore(6)
            var consultas = 0
            while (true) {
                val msg = c.objeto()
                if (msg.has("peticion")) {
                    val dentro = ++consultas <= MAX_CONSULTAS
                    // Un servidor caído es un fallo de esa consulta, no de todo el plugin.
                    hilo {
                        turnos.acquire()
                        val r = try { require(dentro); consultar(msg, proxy) } catch (_: Exception) {
                            mapOf("estado" to 502, "url" to msg["peticion"].asText(), "datos" to ByteArray(0), "cab" to emptyMap<String,String>())
                        } finally { turnos.release() }
                        if (r["bloqueo"] == true) bloqueado.set(true)
                        registro("${msg["metodo"].asText()} ${runCatching { URI(msg["peticion"].asText()).host }.getOrNull()} ${r["estado"]}")
                        try { c.responder(r + ("n" to msg["n"].asInt())) } catch (_: Exception) { /* el plugin ya terminó */ }
                    }
                } else {
                    if (msg.has("error")) {
                        registro("error ${msg["error"].asText()} ${msg.path("detalle").asText()}")
                        val codigo = msg["error"].asText()
                        if (codigo in setOf("recursos","clase","webview")) throw Incompatible(codigo)
                        if (bloqueado.get()) throw Incompatible("bloqueo")
                        error("No se pudo ejecutar")
                    }
                    return@limitado requireNotNull(msg["resultado"]).also {
                        require(it.isArray)
                        if (it.isEmpty && bloqueado.get()) throw Incompatible("bloqueo")
                    }
                }
            }
            @Suppress("UNREACHABLE_CODE") error("Canal cerrado")
        }
    }
}

private fun HttpExchange.jsonRespuesta(valor: Any, codigo: Int = 200) {
    val b = json.writeValueAsBytes(valor)
    responseHeaders.set("Content-Type","application/json")
    sendResponseHeaders(codigo,b.size.toLong())
    responseBody.use { it.write(b) }
}

private fun HttpExchange.parametros(): ObjectNode {
    val o = if (requestMethod == "POST") {
        val bytes = requestBody.readNBytes(32769)
        require(bytes.size <= 32768)
        json.readTree(bytes) as ObjectNode
    } else json.createObjectNode()
    fun dec(v: String) = URLDecoder.decode(v, Charsets.UTF_8)
    requestURI.rawQuery?.split("&")?.forEach {
        if (it.contains('=')) o.put(dec(it.substringBefore('=')), dec(it.substringAfter('=')))
    }
    return o
}

class Servicio(private val carpeta: File, private val token: String,
    private val ejecutar: (ByteArray, JsonNode, String?) -> JsonNode = { b,q,p -> invocar(b,q,p) },
    private val bajar: (String, String?, Int) -> ByteArray = ::descargar) {
    private val limite = Semaphore(48)
    private val candados = Array(32) { Any() }
    init {
        require(token.isNotBlank())
        carpeta.mkdirs()
    }
    private fun guardar(f: File, b: ByteArray) {
        val tmp = File.createTempFile("nuevo", ".tmp", carpeta)
        try {
            tmp.writeBytes(b)
            Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        } finally { tmp.delete() }
    }
    private fun operar(x: HttpExchange) {
        val path = x.requestURI.path
        val verbo = x.requestMethod
        val q = x.parametros()
        val proxy = q.remove("proxy")?.takeUnless { it.isNull }?.asText() ?: x.requestHeaders.getFirst("X-Proxy")
        if (proxy != null) require(proxy.isNotBlank())
        if (path == "/f" && verbo == "GET") {
            val cab = x.requestHeaders.entries.filter { it.key.lowercase() in permitidas && it.key.lowercase() !in setOf("authorization","cookie") }
                .associate { it.key to it.value.first() }
            pedir(q["u"].asText(), proxy, cab, segundos = 0) { estado,h,url,entrada ->
                x.responseHeaders.set("x-relay-final", url)
                for (k in listOf("content-type","accept-ranges","content-range","last-modified","etag"))
                    h[k]?.let { x.responseHeaders.set(k,it) }
                x.sendResponseHeaders(estado, if ("content-encoding" in h) 0 else h["content-length"]?.toLongOrNull() ?: 0)
                x.responseBody.use { entrada.copyTo(it) }
            }
            return
        }
        if (path == "/repos" && verbo == "POST") {
            val bytes = bajar(q["url"].asText(), proxy, MAX_PAGINA)
            x.jsonRespuesta(mapOf("texto" to bytes.decodeToString()))
            return
        }
        if (path == "/plugins" && verbo == "GET") {
            x.jsonRespuesta(carpeta.listFiles().orEmpty().filter { it.extension == "json" }.map { json.readTree(it) })
            return
        }
        val instalar = path == "/plugins" && verbo == "POST"
        val partes = path.split("/")
        require(partes.getOrNull(1) == "plugins")
        val id = if (instalar) q["id"]?.asText() ?: java.util.UUID.randomUUID().toString() else partes[2]
        require(identificador.matches(id))
        val archivo = File(carpeta,"$id.cs3")
        val estado = File(carpeta,"$id.json")
        synchronized(candados[id.hashCode() and 31]) {
            fun registrar(motivo: String? = null): Any {
                val info = mapOf("id" to id, "compatible" to (motivo == null), "motivo" to motivo)
                guardar(estado,json.writeValueAsBytes(info))
                return info
            }
            if (instalar) {
                val bytes = bajar(q["url"].asText(), proxy, MAX_PLUGIN)
                comprobarHash(bytes,(q["sha256"] ?: q["fileHash"])?.takeUnless { it.isNull }?.asText())
                try {
                    ejecutar(bytes, json.createObjectNode().put("accion","listas"), proxy)
                    guardar(archivo,bytes)
                    x.jsonRespuesta(registrar())
                } catch (e: Incompatible) {
                    archivo.delete()
                    x.jsonRespuesta(registrar(e.motivo))
                }
                return
            }
            if (verbo == "DELETE" && partes.size == 3) {
                archivo.delete()
                estado.delete()
                x.jsonRespuesta(mapOf("id" to id))
                return
            }
            if (!archivo.isFile) { x.jsonRespuesta(mapOf("error" to "ausente"),404); return }
            require(partes.size == 4 && partes[3] in setOf("listas","lista","buscar","fuentes"))
            require(verbo == "POST" || verbo == "GET" && partes[3] != "fuentes")
            try {
                x.jsonRespuesta(ejecutar(archivo.readBytes(),q.put("accion",partes[3]),proxy))
            } catch (e: Incompatible) {
                // El sitio puede dejar de pedir la verificación; los demás motivos dependen del plugin.
                x.jsonRespuesta(if (e.motivo == "bloqueo") mapOf("id" to id, "compatible" to true, "motivo" to e.motivo) else registrar(e.motivo),422)
            }
        }
    }
    fun servidor(puerto: Int): HttpServer {
        val s = HttpServer.create(InetSocketAddress(puerto), 32)
        s.executor = Executors.newCachedThreadPool()
        s.createContext("/") { x ->
            x.use {
                x.responseHeaders.set("Cache-Control","no-store")
                val clave = x.requestHeaders.getFirst("x-relay-token") ?: x.requestHeaders.getFirst("Authorization")?.removePrefix("Bearer ").orEmpty()
                if (!MessageDigest.isEqual(clave.toByteArray(), token.toByteArray())) { x.sendResponseHeaders(401,-1); return@use }
                if (!limite.tryAcquire()) { x.sendResponseHeaders(429,-1); return@use }
                try { operar(x) }
                catch (e: Exception) {
                    if (x.responseCode < 0) x.jsonRespuesta(mapOf("error" to "solicitud"), if (e is IllegalArgumentException) 400 else 502)
                } finally { limite.release() }
            }
        }
        return s
    }
}

fun main(args: Array<String>) {
    when (args.firstOrNull()) {
        "plugin" -> { procesar(); exitProcess(0) }
        "ejecutor" -> escuchar()
        else -> Servicio(File("/datos"), requireNotNull(System.getenv("CLOUDSTREAM_TOKEN"))).servidor(8080).start()
    }
}
