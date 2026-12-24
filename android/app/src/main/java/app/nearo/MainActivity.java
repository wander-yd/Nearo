package app.nearo;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;
import java.io.IOException;

/** Shows the Nearo site and nothing else. Every other address goes to its own app, never to a browser. */
public class MainActivity extends Activity {
  // The end of this room's own timer, as public/app.js keeps it (roomKey), or 0.
  private static final String TIMER_END = "(() => { try { return JSON.parse(localStorage.getItem('body-doubling:' + location.pathname)).end || 0; } catch { return 0; } })()";

  private FrameLayout root;
  private WebView web;
  private LinearLayout cover;
  private TextView message;
  private Button retry;
  private Uri site;
  private SharedPreferences prefs;
  private boolean failed;
  private boolean visible;
  /** Waits for a photo while the camera or the gallery is open. */
  private ValueCallback<Uri[]> picking;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    site = Uri.parse(getString(R.string.site));
    prefs = getSharedPreferences("app", MODE_PRIVATE);
    WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);

    root = new FrameLayout(this);
    root.setBackgroundColor(getColor(R.color.background));
    // Keep the page clear of the status bar, the camera hole and the keyboard.
    root.setOnApplyWindowInsetsListener((view, insets) -> {
      Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return WindowInsets.CONSUMED;
    });
    web = new WebView(this);
    web.setBackgroundColor(getColor(R.color.background));
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    // Lets the page know it runs in this app, and what the app can do: from 2 on, photos.
    settings.setUserAgentString(settings.getUserAgentString() + " NearoApp/2");
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new Chrome());
    root.addView(web);
    addCover();
    setContentView(root);

    if (state == null || web.restoreState(state) == null) open(getIntent());
  }

  /** What shows until the page does: free hosting can take a minute to wake up. */
  private void addCover() {
    message = new TextView(this);
    message.setTextColor(0xFFF5E8D5);
    message.setTextSize(16);
    message.setGravity(Gravity.CENTER);
    retry = new Button(this);
    retry.setText(R.string.retry);
    retry.setOnClickListener(view -> { showOpening(); web.reload(); });
    cover = new LinearLayout(this);
    cover.setOrientation(LinearLayout.VERTICAL);
    cover.setGravity(Gravity.CENTER);
    cover.setBackgroundColor(getColor(R.color.background));
    cover.setClickable(true);
    LinearLayout.LayoutParams wrap = new LinearLayout.LayoutParams(-2, -2);
    wrap.topMargin = (int) (16 * getResources().getDisplayMetrics().density);
    cover.addView(message, new LinearLayout.LayoutParams(-2, -2));
    cover.addView(retry, wrap);
    root.addView(cover);
    showOpening();
  }

  private void showOpening() {
    failed = false;
    message.setText(R.string.opening);
    retry.setVisibility(View.GONE);
    cover.setVisibility(View.VISIBLE);
  }

  private boolean isNearo(Uri uri) {
    return site.getScheme().equals(uri.getScheme()) && site.getAuthority().equals(uri.getAuthority());
  }

  private void open(Intent intent) {
    Uri link = intent.getData();
    if (link != null && isNearo(link)) web.loadUrl(link.toString());
    // This app has its own storage, so the first time it starts at "link this device".
    else web.loadUrl(site + (prefs.getBoolean("linked", false) ? "/" : "/pair"));
  }

  @Override protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    if (intent.getData() != null && isNearo(intent.getData())) open(intent);
  }

  private void leave(Uri uri) {
    Intent view = new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE);
    String scheme = String.valueOf(uri.getScheme());
    if (scheme.equals("https") || scheme.equals("http")) view.addFlags(Intent.FLAG_ACTIVITY_REQUIRE_NON_BROWSER);
    if ("drive.google.com".equals(uri.getHost())) view.setPackage("com.google.android.apps.docs");
    if ("photos.app.goo.gl".equals(uri.getHost()) || "photos.google.com".equals(uri.getHost())) view.setPackage("com.google.android.apps.photos");
    try {
      startActivity(view);
    } catch (ActivityNotFoundException | SecurityException nobody) {
      Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show();
    }
  }

  /** Also needed for confirm(). */
  private class Chrome extends WebChromeClient {
    // The phone's own camera app takes the photo, so Nearo needs no camera permission.
    @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
      picked(null); // an earlier question that never got its answer
      Intent camera = camera();
      Intent open = camera;
      if (!params.isCaptureEnabled() || camera == null) {
        Intent gallery = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
        open = Intent.createChooser(gallery, null);
        if (camera != null) open.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camera });
      }
      picking = callback;
      try {
        startActivityForResult(open, 1);
      } catch (ActivityNotFoundException | SecurityException nobody) {
        picked(null);
        Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_LONG).show();
      }
      return true;
    }
  }

  /** Asks the camera app for one photo, into an empty file of ours. */
  private Intent camera() {
    File shot = Shot.file(this);
    try {
      shot.delete();
      if (!shot.createNewFile()) return null;
    } catch (IOException full) {
      return null;
    }
    Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, Shot.ADDRESS);
    camera.setClipData(ClipData.newRawUri(null, Shot.ADDRESS));
    return camera.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
  }

  /** The page gets its answer, also when it is nothing: otherwise it never asks again. */
  private void picked(Uri photo) {
    ValueCallback<Uri[]> page = picking;
    picking = null;
    if (page != null) page.onReceiveValue(photo == null ? null : new Uri[] { photo });
  }

  @Override protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    Uri chosen = data == null ? null : data.getData();
    if (result != RESULT_OK) picked(null);
    else if (chosen != null && !Shot.ADDRESS.equals(chosen) && "content".equals(chosen.getScheme())) picked(chosen); // from the gallery
    else picked(Shot.file(this).length() > 0 ? Shot.ADDRESS : null);
  }

  private class Client extends WebViewClient {
    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
      if (isNearo(request.getUrl())) return false;
      // Only a real tap may open another app.
      if (request.isForMainFrame() && request.hasGesture()) leave(request.getUrl());
      return true;
    }

    @Override public void onPageCommitVisible(WebView view, String url) {
      if (!failed) cover.setVisibility(View.GONE);
    }

    @Override public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
      Uri uri = Uri.parse(url);
      if (!isNearo(uri) || "/pair".equals(uri.getPath())) return;
      if (!prefs.getBoolean("linked", false)) prefs.edit().putBoolean("linked", true).apply();
      if (Build.VERSION.SDK_INT >= 33 && String.valueOf(uri.getPath()).startsWith("/r/") && !prefs.getBoolean("asked", false)
          && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        prefs.edit().putBoolean("asked", true).apply();
        requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 0);
      }
    }

    @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
      if (!request.isForMainFrame()) return;
      failed = true;
      message.setText(R.string.offline);
      retry.setVisibility(View.VISIBLE);
      cover.setVisibility(View.VISIBLE);
    }

    @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
      // The phone ran out of memory: start the page again instead of crashing.
      root.removeView(web);
      web.destroy();
      web = null;
      recreate();
      return true;
    }
  }

  @Override protected void onStart() {
    super.onStart();
    visible = true;
    TimerEnd.cancel(this);
    Update.check(this);
    Intent question = Update.takeQuestion();
    if (question != null) startActivity(question);
  }

  // Off screen or locked: the phone rings for a running timer, and with none
  // running a waiting update can be installed, unless a photo is being taken.
  @Override protected void onStop() {
    super.onStop();
    visible = false;
    Log.i("Nearo", "Off screen");
    if (web == null || web.getUrl() == null || !isNearo(Uri.parse(web.getUrl()))) return;
    web.evaluateJavascript(TIMER_END, value -> {
      Log.i("Nearo", "Timer ends at " + value);
      if (visible) return;
      try {
        long end = (long) Double.parseDouble(value);
        if (end > System.currentTimeMillis()) TimerEnd.schedule(this, end);
        else if (picking == null) {
          Shot.file(this).delete(); // the page has long read it
          Update.installIfReady(this);
        }
      } catch (NumberFormatException unknown) { /* the page did not answer */ }
    });
  }

  @Override protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    if (web != null) web.saveState(state);
  }

  @Override protected void onDestroy() {
    if (web != null) web.destroy();
    super.onDestroy();
  }

  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() {
    if (web != null && web.canGoBack()) web.goBack();
    else moveTaskToBack(true);
  }
}
