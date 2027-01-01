// SPDX-License-Identifier: GPL-3.0-or-later
package android.util

// Los mensajes del plugin pueden contener enlaces temporales.
@Suppress("UNUSED_PARAMETER")
object Log {
    @JvmStatic @JvmOverloads fun d(tag: String?, msg: String?, t: Throwable? = null) = 0
    @JvmStatic @JvmOverloads fun e(tag: String?, msg: String?, t: Throwable? = null) = 0
    @JvmStatic @JvmOverloads fun i(tag: String?, msg: String?, t: Throwable? = null) = 0
    @JvmStatic @JvmOverloads fun w(tag: String?, msg: String?, t: Throwable? = null) = 0
    @JvmStatic @JvmOverloads fun v(tag: String?, msg: String?, t: Throwable? = null) = 0
}

object Base64 {
    const val DEFAULT = 0
    const val NO_PADDING = 1
    const val NO_WRAP = 2
    const val CRLF = 4
    const val URL_SAFE = 8
    @JvmStatic fun decode(data: String, flags: Int): ByteArray {
        val decoder = if (flags and URL_SAFE != 0) java.util.Base64.getUrlDecoder() else java.util.Base64.getDecoder()
        return decoder.decode(data.filterNot { it.isWhitespace() })
    }
    @JvmStatic fun decode(data: ByteArray, flags: Int) = decode(data.decodeToString(), flags)
    @JvmStatic fun encodeToString(data: ByteArray, flags: Int): String {
        var enc = if (flags and URL_SAFE != 0) java.util.Base64.getUrlEncoder() else java.util.Base64.getEncoder()
        if (flags and NO_PADDING != 0) enc = enc.withoutPadding()
        val s = enc.encodeToString(data)
        if (flags and NO_WRAP != 0 || s.isEmpty()) return s
        val salto = if (flags and CRLF != 0) "\r\n" else "\n"
        return s.chunked(76).joinToString(salto, postfix = salto)
    }
    @JvmStatic fun encode(data: ByteArray, flags: Int) = encodeToString(data, flags).encodeToByteArray()
}
