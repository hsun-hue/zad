package io.github.hsunhue.zad

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.util.Log
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader

/** The app: Zād's pages and its whole library, bundled, in a WebView. Nothing is loaded from outside the app. */
class MainActivity : ComponentActivity() {
    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val START = "https://$HOST/assets/www/index.html"
        private const val TAG = "Zad"
    }

    private lateinit var web: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        val bg = Color.rgb(15, 26, 23)
        val root = FrameLayout(this).apply { setBackgroundColor(bg) }
        web = WebView(this).apply {
            setBackgroundColor(bg)
            overScrollMode = WebView.OVER_SCROLL_NEVER
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.textZoom = 100
        }
        root.addView(web, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)
        // the status bar and the gesture bar: the page is kept clear of both
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }

        val loader = WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                // only the app's own files are ever served
                if (request.url.host != HOST) return WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), null)
                return loader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.url.host != HOST
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                Log.i("ZadPage", "${m.message()} (${m.sourceId()}:${m.lineNumber()})")
                return true
            }
        }
        web.addJavascriptInterface(Bridge(this, web), "ZadNative")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript("(window.__zadBack && window.__zadBack()) ? 1 : 0") { r ->
                    if (r != "1") { isEnabled = false; onBackPressedDispatcher.onBackPressed(); isEnabled = true }
                }
            }
        })

        if (savedInstanceState == null) web.loadUrl(start(intent)) else web.restoreState(savedInstanceState)
    }

    // "go" names a screen to open straight away (used by the checks on the emulator)
    private fun start(i: Intent?): String {
        val go = i?.getStringExtra("go")?.filter { it.isLetterOrDigit() || it == '-' }
        return if (go.isNullOrEmpty()) START else "$START#$go"
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val go = intent.getStringExtra("go")?.filter { it.isLetterOrDigit() || it == '-' }
        // the same page with another "#...": set it and load the page afresh
        if (!go.isNullOrEmpty()) web.evaluateJavascript("location.hash = '$go'; location.reload();", null)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
    }

    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
        super.onDestroy()
        Log.i(TAG, "closed")
    }
}

/** What the page can ask of the phone: to show a hadith on the widget, and to fetch from the one allowed source. */
class Bridge(private val activity: ComponentActivity, private val web: WebView) {
    companion object {
        /** The only address the app ever contacts. */
        const val ALLOWED = "https://hadeethenc.com/api/v1/"
    }

    @JavascriptInterface
    fun setWidget(text: String, ref: String) {
        val ctx = activity.applicationContext
        ctx.getSharedPreferences("zad", Context.MODE_PRIVATE).edit()
            .putString("w_text", text.take(600)).putString("w_ref", ref.take(80)).apply()
        DeckWidget.refresh(ctx)
    }

    /** GET [url] (HadeethEnc's API only) and hand the text back to the page as __zadNet(id, ok, body). */
    @JavascriptInterface
    fun fetch(id: String, url: String) {
        val key = id.filter { it.isLetterOrDigit() }.take(24)
        Thread {
            var ok = false
            var body = ""
            try {
                val u = java.net.URL(url)
                if (!url.startsWith(ALLOWED) || u.protocol != "https" || u.host != "hadeethenc.com") throw SecurityException("not allowed")
                val c = u.openConnection() as javax.net.ssl.HttpsURLConnection
                c.connectTimeout = 15000
                c.readTimeout = 20000
                c.instanceFollowRedirects = false
                c.setRequestProperty("Accept", "application/json")
                try {
                    if (c.responseCode == 200) {
                        body = c.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                        ok = true
                    } else body = "HTTP ${c.responseCode}"
                } finally {
                    c.disconnect()
                }
            } catch (e: Exception) {
                body = e.javaClass.simpleName
            }
            val js = "window.__zadNet && __zadNet('$key', $ok, ${org.json.JSONObject.quote(body)})"
            activity.runOnUiThread { web.evaluateJavascript(js, null) }
        }.start()
    }
}
