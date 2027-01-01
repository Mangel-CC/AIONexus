import java.util.zip.ZipFile

plugins {
    kotlin("jvm") version "2.4.10"
    application
}
kotlin { jvmToolchain(21) }
repositories {
    mavenCentral()
    google { content { includeGroup("com.android.tools"); includeGroup("androidx.annotation") } }
    maven("https://jitpack.io") { content { includeGroupByRegex("com[.]github[.].*") } }
}
val d8 by configurations.creating
val ejemplo = sourceSets.create("ejemplo")
kotlin.sourceSets.named("ejemplo") { kotlin.srcDir("prueba") }
ejemplo.compileClasspath += sourceSets.main.get().output + configurations.compileClasspath.get()

dependencies {
    implementation("com.github.recloudstream.cloudstream:library-jvm:4.9.1")
    implementation("com.github.Blatzar:NiceHttp:0.4.18")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("de.femtopedia.dex2jar:dex-translator:2.4.37")
    implementation("com.google.code.gson:gson:2.13.1")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin:2.16.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core-jvm:1.11.0")
    d8("com.android.tools:r8:8.9.35")
}

val clases by tasks.registering(Jar::class) {
    from(ejemplo.output)
    archiveClassifier.set("prueba")
}
val destino = layout.buildDirectory.dir("dex")
val dex by tasks.registering(JavaExec::class) {
    dependsOn(clases)
    classpath = d8
    mainClass.set("com.android.tools.r8.D8")
    doFirst {
        destino.get().asFile.mkdirs()
        args("--min-api", "26", "--output", destino.get().asFile, clases.get().archiveFile.get().asFile)
    }
}
val sintetico by tasks.registering(Zip::class) {
    dependsOn(dex)
    archiveFileName.set("ejemplo.cs3")
    from("prueba/manifest.json")
    from(destino)
}
application { mainClass.set("nexus.ServicioKt") }
val servicio by tasks.registering(JavaExec::class) {
    dependsOn(sintetico, tasks.testClasses)
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("nexus.ServicioPruebaKt")
    doFirst { args(sintetico.get().archiveFile.get().asFile) }
}
val verificar by tasks.registering(JavaExec::class) {
    dependsOn(sintetico, tasks.testClasses)
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("nexus.VerificarKt")
    doFirst { args(sintetico.get().archiveFile.get().asFile) }
}
tasks.test { failOnNoDiscoveredTests = false }
tasks.check { dependsOn(verificar, servicio) }

// Licencia y avisos de cada biblioteca incluida. Se detiene si alguna no declara licencia.
val avisos by tasks.registering {
    val salida = layout.buildDirectory.dir("avisos")
    outputs.dir(salida)
    doLast {
        val lector = javax.xml.parsers.DocumentBuilderFactory.newInstance().apply {
            setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
        }
        fun hijos(n: org.w3c.dom.Node, nombre: String) =
            (0 until n.childNodes.length).map { n.childNodes.item(it) }.filter { it.nodeName == nombre }
        fun texto(n: org.w3c.dom.Node, vararg ruta: String): String? =
            ruta.fold(n as org.w3c.dom.Node?) { x, r -> x?.let { hijos(it, r).firstOrNull() } }?.textContent?.trim()
        fun pom(id: String): org.w3c.dom.Node = lector.newDocumentBuilder().parse(
            configurations.detachedConfiguration(dependencies.create("$id@pom")).apply { isTransitive = false }.singleFile).documentElement
        fun datos(id: String): Pair<List<String>, String?> {
            val p = pom(id)
            val propias = hijos(p, "licenses").flatMap { hijos(it, "license") }.mapNotNull { texto(it, "name") }
            val sitio = texto(p, "scm", "url") ?: texto(p, "url")
            val padre = hijos(p, "parent").firstOrNull()
            if (padre == null || (propias.isNotEmpty() && sitio != null)) return propias to sitio
            val (l, s) = datos(listOf("groupId", "artifactId", "version").joinToString(":") { texto(padre, it)!! })
            return propias.ifEmpty { l } to (sitio ?: s)
        }
        // No declaran la licencia en su ficha de Maven. Comprobada en el código de cada versión.
        val comprobadas = mapOf(
            "com.github.recloudstream.cloudstream:library-jvm:4.9.1" to (listOf("GPL-3.0") to "https://github.com/recloudstream/cloudstream/tree/v4.9.1"),
            "com.github.TeamNewPipe:nanojson:e9d656ddb49a412a5a0a5d5ef20ca7ef09549996" to
                (listOf("Apache-2.0, Copyright 2011 The nanojson Authors") to "https://github.com/TeamNewPipe/nanojson/tree/e9d656ddb49a412a5a0a5d5ef20ca7ef09549996"),
        )
        val filas = mutableListOf<String>()
        val faltan = mutableListOf<String>()
        salida.get().file("textos.txt").asFile.printWriter().use { w ->
            configurations.runtimeClasspath.get().incoming.artifacts.artifacts.sortedBy { it.file.name }.forEach { a ->
                val id = a.id.componentIdentifier.displayName
                val (licencias, sitio) = comprobadas[id] ?: datos(id)
                if (licencias.isEmpty() || sitio == null) faltan += "$id licencias=$licencias sitio=$sitio"
                var n = 0
                ZipFile(a.file).use { z ->
                    z.entries().asSequence().filter { !it.isDirectory &&
                        Regex("(^|/)(licen[sc]e|notice|copying|copyright)[^/]*$", RegexOption.IGNORE_CASE).containsMatchIn(it.name) && !it.name.endsWith(".class") }
                        .forEach { n++; w.println("\n--- $id / ${it.name} ---\n" + z.getInputStream(it).reader().readText()) }
                }
                filas += listOf(id, licencias.joinToString(" / "), sitio, n).joinToString("\t")
            }
        }
        salida.get().file("bibliotecas.tsv").asFile.writeText(filas.joinToString("\n", postfix = "\n"))
        if (faltan.isNotEmpty()) throw GradleException("Bibliotecas sin licencia:\n" + faltan.joinToString("\n"))
    }
}
