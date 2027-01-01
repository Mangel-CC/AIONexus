// SPDX-License-Identifier: GPL-3.0-or-later
package nexus

import com.sun.net.httpserver.HttpServer
import java.io.File
import java.net.*
import java.net.http.*
import java.nio.file.Files
import java.security.MessageDigest
import kotlin.concurrent.thread
import kotlin.system.exitProcess

/** Servicio completo con el plugin sintético, sin salir a Internet. */
fun main(args: Array<String>) {
    val plugin = File(args.single()).readBytes()
    val socket = Files.createTempDirectory("canal").resolve("motor.sock")
    thread(isDaemon = true) { escuchar(socket) }
    val servicio = Servicio(Files.createTempDirectory("datos").toFile(), "clave",
        { b, q, p -> invocar(b, q, p, socket) }, { url, _, _ -> if (url.endsWith(".cs3")) plugin else "{}".toByteArray() }).servidor(0)
    servicio.start()
    val http = HttpClient.newHttpClient()
    val base = "http://127.0.0.1:${servicio.address.port}"
    fun llamar(verbo: String, ruta: String, cuerpo: String = "", clave: String = "clave"): Pair<Int, String> {
        val r = http.send(HttpRequest.newBuilder(URI(base + ruta)).header("x-relay-token", clave)
            .method(verbo, HttpRequest.BodyPublishers.ofString(cuerpo)).build(), HttpResponse.BodyHandlers.ofString())
        return r.statusCode() to r.body()
    }
    check(llamar("GET", "/plugins", clave = "otra").first == 401)
    check(llamar("POST", "/plugins", """{"id":"p","url":"https://x/a.cs3","sha256":"sha256-00"}""").first == 400)
    val hash = java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(plugin))
    val alta = llamar("POST", "/plugins", """{"id":"p","url":"https://x/a.cs3","sha256":"sha256-$hash"}""")
    check(alta.first == 200 && json.readTree(alta.second)["compatible"].asBoolean()) { alta }
    check(llamar("GET", "/plugins/p/listas").second == """["Estrenos"]""")
    check(json.readTree(llamar("GET", "/plugins/p/buscar?q=Luna").second).single()["nombre"].asText() == "Luna")
    check(json.readTree(llamar("GET", "/plugins/p/lista?nombre=Estrenos&pagina=1").second).size() == 1)
    val fuentes = llamar("POST", "/plugins/p/fuentes", """{"titulo":"Luna","anio":2024}""")
    check(fuentes.first == 200) { fuentes }
    // La dirección de un plugin nunca puede ser interna; la del proxy la elige la instalación.
    for (u in listOf("http://127.0.0.1/", "http://169.254.169.254/", "http://[::1]/", "http://10.0.0.0/", "file:///etc/passwd"))
        check(runCatching { descargar(u, null, 10) }.isFailure) { u }
    check(llamar("DELETE", "/plugins/p").first == 200 && llamar("GET", "/plugins/p/listas").first == 404)

    var tuneles = 0
    val proxy = ServerSocket(0, 5, InetAddress.getLoopbackAddress())
    thread(isDaemon = true) {
        while (true) (try { proxy.accept() } catch (_: SocketException) { break }).use { s ->
            val l = s.getInputStream().bufferedReader()
            check(l.readLine().startsWith("CONNECT 93.184.215.14:80"))
            while (l.readLine().isNotEmpty()) Unit
            tuneles++
            s.getOutputStream().write("HTTP/1.1 200 OK\r\n\r\n".toByteArray())
            check(l.readLine().startsWith("GET /a"))
            while (l.readLine().isNotEmpty()) Unit
            s.getOutputStream().write("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok".toByteArray())
        }
    }
    val fijo = { _: URI -> "93.184.215.14" }
    val texto = pedir("http://sitio.invalid/a", "http://127.0.0.1:${proxy.localPort}", resolver = fijo) { estado, _, _, e -> check(estado == 200); e.readAllBytes().decodeToString() }
    check(texto == "ok" && tuneles == 1)
    proxy.close()
    check(runCatching { pedir("http://sitio.invalid/a", "http://127.0.0.1:9", resolver = fijo) { _, _, _, _ -> 1 } }.isFailure)
    println("Servicio correcto")
    exitProcess(0)
}
