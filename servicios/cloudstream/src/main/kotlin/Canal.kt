// SPDX-License-Identifier: GPL-3.0-or-later
package nexus

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.*
import java.net.*
import java.nio.channels.*
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

val json = ObjectMapper()
const val MAX_PLUGIN = 16 * 1024 * 1024
const val MAX_PAGINA = 3 * 1024 * 1024
const val MAX_MENSAJE = 5 * 1024 * 1024
const val MAX_CONSULTAS = 40
val canal = Path.of("/canal/motor.sock")

class Canal(entrada: InputStream, salida: OutputStream) {
    private val leer = DataInputStream(entrada.buffered())
    private val escribir = DataOutputStream(salida.buffered())
    constructor(socket: SocketChannel): this(Channels.newInputStream(socket), Channels.newOutputStream(socket))

    fun recibir(max: Int = MAX_MENSAJE): ByteArray {
        val n = leer.readInt()
        require(n in 1..max)
        return ByteArray(n).also { leer.readFully(it) }
    }
    fun enviar(b: ByteArray) = synchronized(escribir) {
        escribir.writeInt(b.size)
        escribir.write(b)
        escribir.flush()
    }
    fun objeto(): JsonNode = json.readTree(recibir())
    fun responder(v: Any) = enviar(json.writeValueAsBytes(v))
}

/** Hilos normales: los virtuales de Java 21 se atascan al leer procesos externos con pocos núcleos. */
fun hilo(accion: () -> Unit): Thread = thread(isDaemon = true, block = accion)

fun <T> limitado(socket: SocketChannel, accion: () -> T): T {
    val reloj = hilo {
        try { Thread.sleep(30000); socket.close() } catch (_: InterruptedException) {}
    }
    return try { accion() } finally { reloj.interrupt() }
}

// El proceso que ejecuta el DEX solo recibe la operación y su propio archivo.
// Una JVM por llamada impide compartir los registros globales de la biblioteca.
fun ejecutarProceso(cliente: Canal) {
    val archivo = cliente.recibir(MAX_PLUGIN)
    val orden = cliente.recibir(32768)
    val dir = Files.createTempDirectory("ejecutor").toFile()
    try {
        val p = ProcessBuilder(
            System.getProperty("java.home") + "/bin/java", "-XX:TieredStopAtLevel=1", "-Xmx220m",
            "-XX:ActiveProcessorCount=2", "-Djava.io.tmpdir=${dir.absolutePath}",
            "-cp", System.getProperty("java.class.path"), "nexus.ServicioKt", "plugin"
        ).apply { environment().clear(); redirectError(ProcessBuilder.Redirect.DISCARD) }.start()
        val reloj = thread(isDaemon = true) { if (!p.waitFor(28, TimeUnit.SECONDS)) p.destroyForcibly() }
        try {
            val hijo = Canal(p.inputStream, p.outputStream)
            hijo.enviar(archivo)
            hijo.enviar(orden)
            // Las respuestas vuelven en cualquier orden: cada consulta lleva su número.
            hilo { try { while (true) hijo.enviar(cliente.recibir()) } catch (_: Exception) { /* terminó */ } }
            while (true) {
                val msg = hijo.recibir()
                cliente.enviar(msg)
                if (!json.readTree(msg).has("peticion")) return
            }
        } finally {
            p.descendants().forEach { it.destroyForcibly() }
            p.destroyForcibly()
            reloj.join(1000)
        }
    } finally { dir.deleteRecursively() }
}

fun escuchar(ruta: Path = canal) {
    Files.deleteIfExists(ruta)
    val servidor = ServerSocketChannel.open(StandardProtocolFamily.UNIX)
    servidor.bind(UnixDomainSocketAddress.of(ruta))
    val plazas = Semaphore((System.getenv("PROCESOS")?.toIntOrNull() ?: 3).coerceIn(1, 8), true)
    while (true) {
        val s = servidor.accept()
        hilo {
            // El reloj de quien llama también corre mientras espera su turno.
            if (!plazas.tryAcquire(20, TimeUnit.SECONDS)) { s.close(); return@hilo }
            try { s.use { limitado(it) { ejecutarProceso(Canal(it)) } } }
            catch (_: Exception) { /* el cliente recibe fin de canal */ }
            finally { plazas.release() }
        }
    }
}
