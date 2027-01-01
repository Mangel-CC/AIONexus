// SPDX-License-Identifier: GPL-3.0-or-later
package com.lagradost.cloudstream3.plugins

import android.content.Context

abstract class Plugin : BasePlugin() {
    companion object {
        // ABI de Compose que algunos plugins Android leen al inicializarse.
        const val `$stable`: Int = 0
    }

    open fun load(context: Context) {}
    override fun load() = load(Context())
}
