package app.nearo;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.PermissionRequest;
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
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** Shows the Nearo site and nothing else. Every other address goes to its own app, never to a browser. */
public class MainActivity extends Activity {
  // The end of this room's own timer, as public/app.js keeps it (roomKey), or 0; -1 when it is not to ring.
  private static final String TIMER_END = "(() => { try { const { end, mute } = JSON.parse(localStorage.getItem('body-doubling:' + location.pathname)); return mute && end > Date.now() ? -1 : end || 0; } catch { return 0; } })()";

  private FrameLayout root;
  private WebView web;
  private Music music;
  private Floating floating;
  private LinearLayout cover;
  private TextView message;
  private Button retry, update;
  private Uri site;
  private SharedPreferences prefs;
  private boolean failed;
  private boolean visible;
  // What the page asked the phone for.
  private static final int PHOTO = 1, FILES = 2, FOLDER = 3;
  /** Waits for files while the camera, the gallery or the music picker is open. */
  private ValueCallback<Uri[]> picking;
  /** Waits for the answer to "may Nearo use the camera?": the page's live camera, or a photo (then takeNow is set). */
  private PermissionRequest filming;
  private Boolean takeNow;
  private static final int CAMERA = 1; // what Android is asked for; 0 is the notifications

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
    // Lets the page know it runs in this app, and what the app can do: from 2 on, photos; from 3 on, music files and passkeys;
    // from 4 on, pausing other music apps; from 5 on, the room over other apps;
    // from 6 on, a scanner and Google for signing in; from 8 on, music that goes on behind other apps;
    // from 9 on, saving a photo to the phone; from 11 on, the live camera;
    // from 12 on, no bell for a focus whose page says so; from 13 on, a floating card with the page's own pictures.
    settings.setUserAgentString(settings.getUserAgentString() + " NearoApp/17");
    settings.setMediaPlaybackRequiresUserGesture(false); // the next song, and the buttons of the phone
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    // Fingerprint sign-in; the site vouches for this app in assetlinks.json.
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)) {
      WebSettingsCompat.setWebAuthenticationSupport(settings, WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP);
    }
    music = new Music(this, web, getString(R.string.site));
    new SignIn(this, web, site);
    Save.listen(this, web, getString(R.string.site));
    Film.listen(this, web, getString(R.string.site));
    floating = new Floating(this, web, getString(R.string.site));
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new Chrome());
    root.addView(web);
    addCover();
    setContentView(root);

    if (state == null || web.restoreState(state) == null) open(getIntent());
    if (state == null && getIntent().getBooleanExtra(Floating.WRITE, false)) floating.write();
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

  /** On phones that install nothing by themselves: a button in the corner while a new version waits. */
  private void showUpdate() {
    if (isDestroyed()) return;
    boolean waits = Update.needsTap(this);
    if (update == null && waits) {
      float dp = getResources().getDisplayMetrics().density;
      update = new Button(this);
      update.setText(R.string.update);
      update.setAllCaps(false);
      update.setTextColor(0xFF2B2118);
      GradientDrawable paper = new GradientDrawable();
      paper.setColor(0xFFEBC38D);
      paper.setCornerRadius(24 * dp);
      update.setBackground(paper);
      update.setPadding((int) (18 * dp), 0, (int) (18 * dp), 0);
      update.setOnClickListener(view -> startActivity(Update.installer()));
      FrameLayout.LayoutParams corner = new FrameLayout.LayoutParams(-2, (int) (48 * dp), Gravity.TOP | Gravity.END);
      corner.topMargin = corner.rightMargin = (int) (12 * dp);
      root.addView(update, corner);
    }
    if (update != null) update.setVisibility(waits ? View.VISIBLE : View.GONE);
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
    if (intent.getBooleanExtra(Floating.WRITE, false)) floating.write();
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
    @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
      picked(); // an earlier question that never got its answer
      List<String> types = new ArrayList<>();
      for (String list : params.getAcceptTypes()) for (String type : list.split(",")) types.add(type.trim());
      Intent open;
      int request;
      if (types.contains(Songs.FOLDER)) {
        open = Songs.folder();
        request = FOLDER;
      } else if (types.stream().anyMatch(type -> type.startsWith("audio/"))) {
        open = Songs.files().putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
        request = FILES;
      } else {
        picking = callback;
        if (mayFilm()) takePhoto(params.isCaptureEnabled());
        else { // an app that has a camera of its own may not open the phone's camera app without this
          takeNow = params.isCaptureEnabled();
          requestPermissions(new String[] { Manifest.permission.CAMERA }, CAMERA);
        }
        return true;
      }
      picking = callback;
      ask(open, request);
      return true;
    }

    /** The page's live camera, never the microphone. */
    @Override public void onPermissionRequest(PermissionRequest request) {
      if (!isNearo(request.getOrigin()) || !List.of(request.getResources()).equals(List.of(PermissionRequest.RESOURCE_VIDEO_CAPTURE))) { request.deny(); return; }
      if (mayFilm()) { request.grant(request.getResources()); return; }
      if (filming != null) filming.deny();
      filming = request;
      requestPermissions(new String[] { Manifest.permission.CAMERA }, CAMERA);
    }

    @Override public void onPermissionRequestCanceled(PermissionRequest request) { if (filming == request) filming = null; }
  }

  private boolean mayFilm() { return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; }

  @Override public void onRequestPermissionsResult(int asked, String[] names, int[] answers) {
    super.onRequestPermissionsResult(asked, names, answers);
    if (asked != CAMERA) return;
    PermissionRequest film = filming;
    Boolean now = takeNow;
    filming = null;
    takeNow = null;
    if (film != null) { if (mayFilm()) film.grant(film.getResources()); else film.deny(); }
    if (now != null && picking != null) takePhoto(now);
  }

  private void takePhoto(boolean now) { ask(photo(now), PHOTO); }

  private void ask(Intent open, int request) {
    try {
      startActivityForResult(open, request);
    } catch (ActivityNotFoundException | SecurityException nobody) {
      picked();
      Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show();
    }
  }

  /** The phone's own camera app takes the photo, or there is a choice between it and the gallery. */
  private Intent photo(boolean now) {
    Intent camera = mayFilm() ? camera() : null;
    if (now && camera != null) return camera;
    Intent gallery = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
    Intent choice = Intent.createChooser(gallery, null);
    if (camera != null) choice.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camera });
    return choice;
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
  private void picked(Uri... files) {
    ValueCallback<Uri[]> page = picking;
    picking = null;
    if (page != null) page.onReceiveValue(files == null || files.length == 0 ? null : files);
  }

  @Override protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    Uri chosen = data == null ? null : data.getData();
    if (result != RESULT_OK) picked();
    else if (request == FILES) picked(Songs.chosen(data));
    else if (request == FOLDER) {
      if (chosen == null || picking == null) { picked(); return; }
      ValueCallback<Uri[]> asked = picking;
      new Thread(() -> {
        Uri[] songs = Songs.inside(this, chosen);
        runOnUiThread(() -> { if (picking == asked) picked(songs); });
      }).start();
    }
    else if (chosen != null && !Shot.ADDRESS.equals(chosen) && "content".equals(chosen.getScheme())) picked(chosen); // from the gallery
    else if (Shot.file(this).length() > 0) picked(Shot.ADDRESS);
    else picked();
  }

  private class Client extends WebViewClient {
    @Override public void onPageStarted(WebView view, String url, Bitmap icon) { Film.close(); } // each page starts with its camera off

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
    Film.inside();
    floating.inside();
    showUpdate();
    Update.check(this, this::showUpdate);
  }

  // Off screen or locked: the phone rings for a running timer, and with none
  // running a waiting update can be installed, unless a photo is being taken or music picked.
  @Override protected void onStop() {
    super.onStop();
    visible = false;
    Log.i("Nearo", "Off screen");
    Film.outside(picking == null);
    if (picking == null) floating.outside(); // not over the camera or the music picker
    if (web == null || web.getUrl() == null || !isNearo(Uri.parse(web.getUrl()))) return;
    web.evaluateJavascript(TIMER_END, value -> {
      Log.i("Nearo", "Timer ends at " + value);
      if (visible) return;
      try {
        long end = (long) Double.parseDouble(value);
        if (end < 0) return;
        if (end > System.currentTimeMillis()) TimerEnd.schedule(this, end);
        else if (picking == null) {
          Shot.file(this).delete(); // the page has long read it
          if (!Playing.isOn() && !Film.isOn()) Update.installIfReady(this); // installing would stop the music, or the camera
        }
      } catch (NumberFormatException unknown) { /* the page did not answer */ }
    });
  }

  @Override protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    if (web != null) web.saveState(state);
  }

  @Override protected void onDestroy() {
    music.close();
    Film.close();
    if (web != null) web.destroy();
    super.onDestroy();
  }

  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() {
    if (web != null && web.canGoBack()) web.goBack();
    else moveTaskToBack(true);
  }
}
