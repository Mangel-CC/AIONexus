// SPDX-License-Identifier: GPL-3.0-or-later
package nexus

import java.io.*
import java.net.*
import java.util.Base64
import com.fasterxml.jackson.databind.JsonNode

fun publica(a: InetAddress): Boolean {
    val b = a.address.map { it.toInt() and 255 }
    if (a.isAnyLocalAddress || a.isLoopbackAddress || a.isLinkLocalAddress ||
        a.isSiteLocalAddress || a.isMulticastAddress) return false
    if (b.size == 16) return b[0] in 32..63 &&
        !(b[0] == 32 && (b[1] == 2 || b[1] == 1 && (b[2] < 2 || b[2] == 13 && b[3] == 184)))
    return b[0] in 1..223 && !(b[0] == 100 && b[1] in 64..127 ||
        b[0] == 192 && b[1] in listOf(0, 88) || b[0] == 198 && b[1] in listOf(18, 19, 51) ||
        b[0] == 203 && b[1] == 0 && b[2] == 113 || a.hostAddress == "168.63.129.16")
}

private fun direccion(u: URI): String = resolver(u, true)
// El proxy lo define la instalación, nunca un plugin: puede estar en la red privada.
private fun direccionProxy(u: URI): String = resolver(u, false)

private fun resolver(u: URI, soloPublica: Boolean): String {
    require(u.host != null && u.port != 0 && u.port <= 65535)
    val ips = InetAddress.getAllByName(u.host)
    require(ips.isNotEmpty() && (!soloPublica || ips.all(::publica)))
    val ip = ips.firstOrNull { it is Inet4Address } ?: ips.first()
    return if (ip is Inet6Address) "[${ip.hostAddress}]" else ip.hostAddress
}

private fun linea(s: InputStream): String {
    val b = ByteArrayOutputStream()
    while (b.size() < 16384) {
        val c = s.read()
        require(c >= 0)
        if (c == 10) return b.toString(Charsets.ISO_8859_1).trimEnd()
        b.write(c)
    }
    error("Cabecera demasiado larga")
}

val permitidas = setOf("accept", "accept-language", "user-agent", "range", "referer", "origin", "content-type",
    "cookie", "x-requested-with", "authorization")

// Se fija la IP pública tanto al conectar directamente como en el túnel.
// La configuración viaja por stdin, fuera de los argumentos del proceso.
fun <T> pedir(url: String, proxy: String?, cab: Map<String, String> = emptyMap(),
              post: ByteArray? = null, segundos: Int = 120, resolver: (URI) -> String = ::direccion, resolverProxy: (URI) -> String = ::direccionProxy,
              consumir: (Int, Map<String,String>, String, InputStream) -> T): T {
    var u = URI(url)
    var headers = cab
    var datos = post
    repeat(5) {
        require(u.scheme in setOf("http", "https") && u.rawUserInfo == null && u.host != null)
        val ip = resolver(u)
        val puerto = if (u.port != -1) u.port else if (u.scheme == "https") 443 else 80
        val config = StringBuilder()
        fun opcion(k: String, v: String) {
            require(v.none { it.code < 32 || it.code == 127 })
            config.append(k).append(" = \"").append(v.replace("\\", "\\\\").replace("\"", "\\\"")).append("\"\n")
        }
        opcion("url", u.toASCIIString())
        opcion("connect-to", "${u.host}:$puerto:$ip:$puerto")
        if (proxy != null) {
            val p = URI(proxy)
            require(p.scheme in setOf("http","https","socks5") && p.port in 1..65535 && p.host != null &&
                p.path in setOf("", "/") && p.query == null && p.fragment == null)
            val destino = resolverProxy(p)
            opcion("proxy", proxy)
            opcion("resolve", "${p.host}:${p.port}:$destino")
            config.append("proxytunnel\n")
        }
        for ((k,v) in headers) if (k.lowercase() in permitidas) opcion("header", "$k: $v")
        datos?.let {
            require(it.size <= 262144)
            opcion("data-raw", it.decodeToString(throwOnInvalidSequence = true))
        }
        val p = ProcessBuilder("curl","-q","-gsS","--proto","=http,https","--http1.1",
            "--suppress-connect-headers","--connect-timeout","5",*(if (segundos > 0) arrayOf("--max-time", segundos.toString()) else arrayOf("--speed-limit","1","--speed-time","600")),"--compressed",
            "-D","-","--config","-").apply { environment().clear(); redirectError(ProcessBuilder.Redirect.DISCARD) }.start()
        try {
            p.outputStream.bufferedWriter().use { it.write(config.toString()) }
            val input = p.inputStream.buffered()
            val estado = linea(input).split(" ")[1].toInt()
            val h = mutableMapOf<String,String>()
            for (i in 0..100) {
                val l = linea(input)
                if (l.isEmpty()) break
                require(i < 100)
                h[l.substringBefore(":").lowercase()] = l.substringAfter(":").trim()
            }
            if (estado in setOf(301,302,303,307,308)) {
                val siguiente = u.resolve(requireNotNull(h["location"]))
                if (siguiente.authority != u.authority || siguiente.scheme != u.scheme) {
                    headers = headers.filterKeys { it.lowercase() !in setOf("cookie","authorization") }
                    require(datos == null || estado == 303)
                }
                if (estado in 301..303) datos = null
                u = siguiente
            } else {
                val resultado = consumir(estado, h, u.toASCIIString(), input)
                check(p.waitFor() == 0)
                return resultado
            }
        } finally { p.destroyForcibly() }
    }
    error("Demasiadas redirecciones")
}

fun descargar(url: String, proxy: String?, max: Int): ByteArray =
    pedir(url, proxy, segundos = 30) { estado, _, _, entrada ->
        check(estado in 200..299)
        entrada.readNBytes(max + 1).also { require(it.size <= max) }
    }

private val verificacion = Regex("(?i)cf-chl-|challenge-platform|g-recaptcha|hcaptcha.com/1/api")

// Una verificación o un rechazo se entrega como 403 sin contenido: no se resuelve ni se repite.
fun consultar(m: JsonNode, proxy: String?): Map<String,Any> {
    val cab = m["cab"].fields().asSequence().associate { it.key to it.value.asText() }
    val metodo = m["metodo"].asText()
    require(metodo in setOf("GET","POST"))
    val datos = if (metodo == "POST") Base64.getDecoder().decode(m["datos"].asText()) else null
    return pedir(m["peticion"].asText(), proxy, cab, datos, 12) { estado, h, url, entrada ->
        val b = entrada.readNBytes(MAX_PAGINA + 1)
        require(b.size <= MAX_PAGINA)
        val rechazo = estado == 403 || h["cf-mitigated"] == "challenge" ||
            estado in setOf(429, 503) && b.decodeToString(0, minOf(b.size, 65536)).contains(verificacion)
        if (rechazo) mapOf("estado" to 403, "url" to url, "datos" to ByteArray(0), "cab" to emptyMap<String,String>(), "bloqueo" to true)
        else mapOf("estado" to estado, "url" to url, "datos" to b, "cab" to
            h.filterKeys { it in setOf("content-type","set-cookie","date","cache-control") })
    }
}
