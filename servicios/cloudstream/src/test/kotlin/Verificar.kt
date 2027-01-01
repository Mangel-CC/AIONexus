// SPDX-License-Identifier: GPL-3.0-or-later
package nexus

import com.lagradost.cloudstream3.*
import java.io.File
import kotlinx.coroutines.runBlocking

fun main(args: Array<String>) = runBlocking {
    // Comprobar el campo JVM sin que Kotlin sustituya la constante al compilar.
    val campo = com.lagradost.cloudstream3.plugins.Plugin::class.java.getField("\$stable")
    check(campo.type == Int::class.javaPrimitiveType && campo.getInt(null) == 0)
    val api = cargar(File(args.single()))
    val lista = api.mainPage.single()
    val pagina = api.getMainPage(1, MainPageRequest(lista.name, lista.data, lista.horizontalImages))
    val titulo = pagina!!.items.single().list.single()
    check(titulo.name == "Luna")
    check(api.search("Otro", 1)!!.items.isEmpty())
    val resultado = api.search(titulo.name, 1)!!.items.single()
    val pelicula = api.load(resultado.url) as MovieLoadResponse
    val enlaces = mutableListOf<String>()
    api.loadLinks(pelicula.dataUrl, false, {}, { enlaces.add(it.url) })
    check(enlaces.single() == "https://cine.invalid/video.mp4")
    println("Plugin sintético correcto")
}
