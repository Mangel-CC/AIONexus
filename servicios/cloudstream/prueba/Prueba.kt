// SPDX-License-Identifier: GPL-3.0-or-later
package ejemplo

import android.content.Context
import com.lagradost.cloudstream3.*
import com.lagradost.cloudstream3.plugins.Plugin
import com.lagradost.cloudstream3.utils.*

class Prueba : Plugin() {
    override fun load(context: Context) = registerMainAPI(Cine())
}

class Cine : MainAPI() {
    override var name = "Prueba"
    override var mainUrl = "https://cine.invalid"
    override val mainPage = listOf(MainPageData("Estrenos", "/estrenos", false))
    override suspend fun getMainPage(page: Int, request: MainPageRequest) =
        newHomePageResponse(request, search("Luna", 1).items)
    // Solo la búsqueda por páginas, como los plugins recientes.
    override suspend fun search(query: String, page: Int) = newSearchResponseList(
        if (query == "Luna") listOf(newMovieSearchResponse("Luna", "/luna", TvType.Movie)) else emptyList(), false)
    override suspend fun load(url: String) = newMovieLoadResponse("Luna", url, TvType.Movie, "luna")
    override suspend fun loadLinks(data: String, isCasting: Boolean, subtitleCallback: (SubtitleFile) -> Unit, callback: (ExtractorLink) -> Unit): Boolean {
        require(data == "luna")
        callback(newExtractorLink(name, name, "$mainUrl/video.mp4", ExtractorLinkType.VIDEO))
        return true
    }
}
