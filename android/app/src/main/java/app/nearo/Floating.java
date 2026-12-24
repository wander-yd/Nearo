package app.nearo;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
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
 * To take the floating room out again: the Float*.java files, this one, its lines in MainActivity and the manifest.
 */
public class Floating extends BroadcastReceiver {
  private final Activity activity;
  private JavaScriptReplyProxy page;
  private String wanted; // the token, while Android asks whether Nearo may show over other apps

  public Floating() { activity = null; } // for Android, which calls onReceive after an update

  Floating(Activity activity, WebView web, String site) {
    this.activity = activity;
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
    WebViewCompat.addWebMessageListener(web, "nearoFloat", Set.of(site), (view, message, origin, mainFrame, reply) -> {
      if (!mainFrame) return;
      page = reply;
      String wish = String.valueOf(message.getData());
      if (wish.startsWith("on ")) {
        wanted = wish.substring(3);
        if (Settings.canDrawOverlays(activity)) begin();
        else activity.startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + activity.getPackageName())));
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
    send(activity, FloatService.HIDE); // it comes out when Nearo leaves the screen
  }

  /** Nearo is on the screen: the floating room makes way. */
  void inside() {
    if (wanted != null && Settings.canDrawOverlays(activity)) begin();
    wanted = null;
    if (isOn(activity)) send(activity, FloatService.HIDE);
    tell(); // it may have been closed, or allowed, meanwhile
  }

  void outside() { if (isOn(activity)) send(activity, FloatService.SHOW); }

  private void tell() {
    if (page != null) page.postMessage(isOn(activity) ? "on" : "off");
  }

  // The file is there while it is switched on, and holds the account's token. Both processes see it.
  private static File file(Context context) { return new File(context.getFilesDir(), "floating"); }

  static boolean isOn(Context context) { return file(context).exists() && Settings.canDrawOverlays(context); }

  static void switchOff(Context context) { file(context).delete(); }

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
