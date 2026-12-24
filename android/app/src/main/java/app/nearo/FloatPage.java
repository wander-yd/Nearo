package app.nearo;

import android.annotation.SuppressLint;
import android.content.Context;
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
import java.io.InputStream;
import java.util.Map;

/** The room's page (FloatRoom.java) in a see-through web view: live 3D, or once to draw power saving's pictures. */
@SuppressLint({ "SetJavaScriptEnabled", "ViewConstructor" })
class FloatPage extends WebView {
  interface Owner { void heard(FloatPage page, String message); }
  private static final String SITE = "https://nearo.invalid"; // a made-up address, answered below: the page loads nothing from the network
  private final Owner owner;

  FloatPage(Context context, FloatRoom room, Owner owner) {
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
        InputStream file = uri.toString().startsWith(SITE + "/") ? room.open(uri.getPath()) : null;
        if (file == null) return new WebResourceResponse("text/plain", "utf-8", 404, "Not here", Map.of(), new ByteArrayInputStream(new byte[0]));
        return new WebResourceResponse(uri.getPath().endsWith(".js") ? "text/javascript" : "text/html", "utf-8", file);
      }

      @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        owner.heard(FloatPage.this, "failed: the phone ran out of memory");
        return true;
      }
    });
  }

  void live(String look, String scene, double angle) {
    loadUrl(SITE + "/index.html?look=" + look + "&angle=" + angle + "&scene=" + Uri.encode(scene));
  }

  void draw(String look, String scene, String key) {
    loadUrl(SITE + "/index.html?saver=1&look=" + look + "&key=" + key + "&scene=" + Uri.encode(scene));
  }

  void say(String message) { evaluateJavascript("window.hear?.(" + org.json.JSONObject.quote(message) + ")", null); }

  @JavascriptInterface public void tell(String message) { post(() -> owner.heard(this, message)); }
}
