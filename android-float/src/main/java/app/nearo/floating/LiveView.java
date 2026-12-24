package app.nearo.floating;

import static java.nio.charset.StandardCharsets.UTF_8;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.Uri;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

/** Live 3D: Nearo's own room in a see-through web view. The page comes with the app; nothing is loaded from the network. */
@SuppressLint({ "SetJavaScriptEnabled", "ViewConstructor" })
class LiveView extends WebView {
  interface Owner { void heard(String message); }
  private static final String SITE = "https://nearo.invalid"; // a made-up address, answered below
  private final Owner owner;

  LiveView(Context context, Owner owner) {
    super(context);
    this.owner = owner;
    setBackgroundColor(Color.TRANSPARENT);
    getSettings().setJavaScriptEnabled(true);
    addJavascriptInterface(this, "Float");
    setWebChromeClient(new WebChromeClient() {
      @Override public boolean onConsoleMessage(ConsoleMessage message) {
        Log.i("NearoFloat", "page: " + message.message());
        return true;
      }
    });
    setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return true; }

      @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String path = String.valueOf(uri.getPath());
        if (uri.toString().startsWith(SITE + "/") && !path.contains("..")) {
          try {
            InputStream file = context.getAssets().open("page" + path);
            // The emulator dies drawing 3D, so the debug build it checks gets a room without.
            if (path.equals("/index.html") && (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
              file = new ByteArrayInputStream(new String(file.readAllBytes(), UTF_8).replace("roomForce = 'live'", "roomForce = 'pictures'").getBytes(UTF_8));
            }
            return new WebResourceResponse(path.endsWith(".js") ? "text/javascript" : "text/html", "utf-8", file);
          } catch (IOException missing) { /* answered below */ }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not here", Map.of(), new ByteArrayInputStream(new byte[0]));
      }

      @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        owner.heard("gone");
        return true;
      }
    });
  }

  void open(String look, String scene, double angle) {
    loadUrl(SITE + "/index.html?look=" + look + "&angle=" + angle + "&scene=" + Uri.encode(scene));
  }

  void say(String message) { evaluateJavascript("window.hear?.('" + message.replace("\\", "\\\\").replace("'", "\\'") + "')", null); }

  @JavascriptInterface public void tell(String message) { post(() -> owner.heard(message)); }
}
