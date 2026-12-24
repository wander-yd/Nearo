package app.nearo.cameratest;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.PowerManager;
import android.util.Log;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;

/** Shows the test page kept inside the app, and tells it how warm and how busy the phone is. */
public class MainActivity extends Activity {
  // The page needs an https address to be allowed a camera. Nothing is ever fetched from it.
  private static final String PAGE = "https://camera-test.invalid/";
  private WebView web;
  private PermissionRequest waiting;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    web = new WebView(this);
    web.setBackgroundColor(0xFF2A1E27);
    web.setOnApplyWindowInsetsListener((view, insets) -> {
      Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
      ((android.view.View) view.getParent()).setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return WindowInsets.CONSUMED;
    });
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setMediaPlaybackRequiresUserGesture(false);
    web.addJavascriptInterface(new Phone(), "phone");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        if (request.getUrl().toString().startsWith(PAGE) && request.getUrl().getPath().equals("/")) {
          try { return new WebResourceResponse("text/html", "utf-8", getAssets().open("index.html")); } catch (IOException gone) { Log.e("cameratest", "no page", gone); }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
      }
      @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return true; }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onPermissionRequest(PermissionRequest request) {
        for (String wanted : request.getResources()) if (!wanted.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) { request.deny(); return; }
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { request.grant(request.getResources()); return; }
        waiting = request;
        requestPermissions(new String[] { Manifest.permission.CAMERA }, 1);
      }
    });
    setContentView(web);
    web.loadUrl(PAGE + (getIntent().hasExtra("fast") ? "?" + getIntent().getStringExtra("fast") : ""));
  }

  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
    if (waiting == null) return;
    if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) waiting.grant(waiting.getResources()); else waiting.deny();
    waiting = null;
  }

  // Off screen the camera and the test stop, as Nearo would.
  @Override protected void onPause() { web.onPause(); super.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

  private class Phone {
    @JavascriptInterface public String now() {
      Intent battery = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
      BatteryManager manager = getSystemService(BatteryManager.class);
      ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
      getSystemService(ActivityManager.class).getMemoryInfo(memory);
      return String.format(Locale.ROOT, "{\"heat\":%.1f,\"level\":%d,\"plugged\":%b,\"current\":%d,\"volts\":%.3f,\"warning\":%d,\"free\":%d}",
        battery.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0, battery.getIntExtra(BatteryManager.EXTRA_LEVEL, 0),
        battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0, manager.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW),
        battery.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0) / 1000.0, getSystemService(PowerManager.class).getCurrentThermalStatus(), memory.availMem >> 20);
    }
    @JavascriptInterface public void share(String text) {
      runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)));
    }
    @JavascriptInterface public void done(String text) { Log.i("cameratest", "RESULT " + text.replace('\n', '|')); }
  }
}
