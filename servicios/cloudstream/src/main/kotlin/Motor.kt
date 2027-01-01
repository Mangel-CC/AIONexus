// SPDX-License-Identifier: GPL-3.0-or-later
package nexus

import com.fasterxml.jackson.databind.ObjectMapper
import com.googlecode.d2j.dex.Dex2jar
import com.lagradost.cloudstream3.*
import com.lagradost.cloudstream3.plugins.BasePlugin
import java.net.URLClassLoader
import java.nio.file.Files
import java.io.File
import java.util.zip.ZipFile

fun cargar(archivo: File): MainAPI {
    val jar = Files.createTempDirectory("cs").resolve("plugin.jar")
    val nombre = ZipFile(archivo).use { zip ->
        fun bytes(n: String, max: Int) =
            zip.getInputStream(requireNotNull(zip.getEntry(n))).use { it.readNBytes(max + 1) }.also { require(it.size <= max) }
        val m = ObjectMapper().readTree(bytes("manifest.json", 65536))
        require(!m.path("requiresResources").asBoolean(false))
        Dex2jar.from(bytes("classes.dex", 16777216)).dontSanitizeNames(true).computeFrames(true).to(jar)
        m.path("pluginClassName").asText()
    }
    val loader = URLClassLoader(arrayOf(jar.toUri().toURL()), BasePlugin::class.java.classLoader)
    val p = loader.loadClass(nombre).asSubclass(BasePlugin::class.java).getDeclaredConstructor().newInstance()
    p.filename = archivo.name
    p.load()
    return APIHolder.allProviders.first()
}
