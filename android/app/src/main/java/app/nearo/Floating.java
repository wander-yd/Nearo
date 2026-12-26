package app.nearo;

import android.Manifest;
import android.app.Activity;
import android.app.StatusBarManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Set;

/**
 * The switch of the room that floats over other apps (FloatService.java), which runs in a process of its own.
 * It is off until the page's settings turn it on.
 *
 * The page gets window.nearoFloat: it sends "on <the account's token>", "off" or "ask", and hears "on" or "off".
 * "card <what the card offers>" and "tiles <names> <pictures>" are for FloatActs.java. It may also hear "own <the ones
 * written on the card>", or "write": they want to write one, and the card does not know how yet.
 * "lang <tag>" says which language Nearo is in, for everything the app itself writes.
 * To take the floating room out again: the Float*.java files, this one, its lines in MainActivity and the manifest.
 */
public class Floating extends BroadcastReceiver {
  private final Activity activity;
  private JavaScriptReplyProxy page;
  static final String WRITE = "write"; // on the way to MainActivity
  private boolean writes;
  private String wanted; // the token, while Android asks whether Nearo may show over other apps

  public Floating() { activity = null; } // for Android, which calls onReceive after an update

  Floating(Activity activity, WebView web, String site) {
    this.activity = activity;
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
    WebViewCompat.addWebMessageListener(web, "nearoFloat", Set.of(site), (view, message, origin, mainFrame, reply) -> {
      if (!mainFrame) return;
      page = reply;
      String wish = String.valueOf(message.getData());
      for (String what : new String[] { "card", "tiles" }) if (wish.startsWith(what + " ")) { FloatActs.keep(activity, what, wish.substring(what.length() + 1)); return; }
      if (wish.startsWith("on ")) {
        wanted = wish.substring(3);
        if (Settings.canDrawOverlays(activity)) begin();
        else activity.startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + activity.getPackageName())));
      } else if (wish.startsWith("lang ")) {
        if (Language.choose(activity, wish.substring(5)) && isOn(activity)) send(activity, FloatService.WORDS);
      } else if (wish.equals("off")) {
        switchOff(activity);
        send(activity, FloatService.OFF);
      }
      tell();
    });
  }

  private void begin() {
    try {
      Files.write(file(activity).toPath(), wanted.getBytes(StandardCharsets.UTF_8));
    } catch (IOException full) {
      Log.w("Nearo", "The floating room cannot start", full);
    }
    wanted = null;
    setAway(activity, false);
    ask();
    send(activity, FloatService.HIDE); // it comes out when Nearo leaves the screen
  }

  /** Nearo is on the screen: the floating room makes way. */
  void inside() {
    if (wanted != null && Settings.canDrawOverlays(activity)) begin();
    else if (isOn(activity)) { ask(); send(activity, FloatService.HIDE); }
    wanted = null;
    tell(); // it may have been closed, or allowed, meanwhile
  }

  /** Its buttons among the notifications, then its switch above them. Each is asked for once. */
  private void ask() {
    if (Build.VERSION.SDK_INT < 33) return;
    SharedPreferences asked = activity.getSharedPreferences("floating", Context.MODE_PRIVATE);
    if (!asked.getBoolean("notices", false) && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
      asked.edit().putBoolean("notices", true).apply();
      activity.requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 0);
    } else if (!asked.getBoolean("tile", false)) {
      asked.edit().putBoolean("tile", true).apply();
      activity.getSystemService(StatusBarManager.class).requestAddTileService(new ComponentName(activity, FloatTile.class),
        activity.getString(R.string.float_name), Icon.createWithResource(activity, R.drawable.float_cabin), activity.getMainExecutor(), answer -> { });
    }
  }

  void outside() { if (isOn(activity)) send(activity, FloatService.SHOW); }

  private void tell() {
    if (page == null) return;
    page.postMessage(isOn(activity) ? "on" : "off");
    String written = FloatActs.written(activity);
    if (written != null) page.postMessage("own " + written);
    if (writes) page.postMessage("write");
    writes = false;
  }

  /** From the card, by way of MainActivity; at once, or as soon as the page is there. */
  void write() {
    writes = true;
    tell();
  }

  // The file is there while it is switched on, and holds the account's token. Both processes see it.
  private static File file(Context context) { return new File(context.getFilesDir(), "floating"); }

  static boolean isOn(Context context) { return file(context).exists() && Settings.canDrawOverlays(context); }

  static void switchOff(Context context) { file(context).delete(); }

  // Put away: switched on, but not on the screen until it is brought back.
  private static File away(Context context) { return new File(context.getFilesDir(), "floating-away"); }

  static boolean isAway(Context context) { return away(context).exists(); }

  static void setAway(Context context, boolean away) {
    try {
      if (away) away(context).createNewFile(); else away(context).delete();
    } catch (IOException full) {
      Log.w("Nearo", "The floating room stays", full);
    }
  }

  static String token(Context context) {
    try {
      return new String(Files.readAllBytes(file(context).toPath()), StandardCharsets.UTF_8);
    } catch (IOException off) {
      return null;
    }
  }

  static void send(Context context, String action) {
    Intent intent = new Intent(context, FloatService.class).setAction(action);
    try {
      if (action.equals(FloatService.OFF)) context.startService(intent); else context.startForegroundService(intent);
    } catch (IllegalStateException notNow) {
      Log.i("Nearo", "The floating room waits: " + notNow);
    }
  }

  /** Updating the app closed it. */
  @Override public void onReceive(Context context, Intent intent) {
    if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction()) && isOn(context)) send(context, FloatService.SHOW);
  }
}
