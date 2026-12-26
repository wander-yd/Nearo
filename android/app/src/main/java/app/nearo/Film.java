package app.nearo;

import android.Manifest;
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Set;

/**
 * Your own live camera, which the page opens and shows to the other one (public/film.js). Behind other apps it goes on
 * only while the floating room is there; Android wants this service and its notification for that. Otherwise, and as
 * soon as the phone is locked or the room is put away, it rests until Nearo itself is on the screen again.
 *
 * The page gets window.nearoFilm: it says "on" while the other one may see it and "off" after that, and hears "stay"
 * or "rest", for when Nearo leaves the screen, and "stop" when the notification's button was pressed.
 */
public class Film extends Service {
  private static final int NOTICE = 9; // TimerEnd has 1, FloatService 7, Playing 8
  private static final String STOP = "stop";
  private static final Handler clock = new Handler(Looper.getMainLooper());
  private static JavaScriptReplyProxy page;
  private static Film running;
  private static Context app;
  private static boolean live, behind, resting; // resting: until Nearo is on the screen again
  private static String told = "";
  private static final Runnable look = new Runnable() {
    @Override public void run() {
      clock.removeCallbacks(this);
      if (!live) return;
      if (!may()) resting = behind;
      tell(resting || !may() ? "rest" : "stay");
      if (resting) end();
      else clock.postDelayed(this, 1000);
    }
  };

  static void listen(MainActivity activity, WebView web, String site) {
    app = activity.getApplicationContext();
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
    WebViewCompat.addWebMessageListener(web, "nearoFilm", Set.of(site), (view, message, origin, mainFrame, reply) -> {
      if (!mainFrame) return;
      if (page != reply) told = "";
      page = reply;
      live = "on".equals(message.getData());
      Log.i("Nearo", "Camera " + message.getData());
      if (!live) end(); else if (!behind) begin();
      look.run();
    });
  }

  static boolean isOn() { return live; }

  /** Nearo left the screen; here: not only for the camera app or a picker. */
  static void outside(boolean here) {
    behind = true;
    if (!here) resting = true;
    look.run();
  }

  static void inside() {
    behind = resting = false;
    if (live && running == null) begin();
    look.run();
  }

  /** The page is gone, and its camera with it. */
  static void close() {
    live = false;
    page = null;
    end();
  }

  private static boolean may() {
    return Floating.isOn(app) && !Floating.isAway(app) && app.getSystemService(PowerManager.class).isInteractive() && !app.getSystemService(KeyguardManager.class).isKeyguardLocked();
  }

  private static void tell(String word) {
    if (page == null || word.equals(told)) return;
    if (!word.equals(STOP)) told = word;
    Log.i("Nearo", "Camera may " + word);
    page.postMessage(word);
  }

  private static void begin() {
    if (app.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return;
    try {
      app.startForegroundService(new Intent(app, Film.class));
    } catch (IllegalStateException notNow) {
      Log.i("Nearo", "The camera will rest behind other apps: " + notNow);
    }
  }

  private static void end() { if (running != null) running.stopSelf(); }

  @Override public IBinder onBind(Intent intent) { return null; }

  @Override public int onStartCommand(Intent intent, int flags, int id) {
    running = this;
    if (intent != null && STOP.equals(intent.getAction())) tell(STOP); // the page then says "off"
    try {
      show();
    } catch (SecurityException refused) { // the camera was forbidden meanwhile
      Log.i("Nearo", "No camera behind other apps: " + refused);
      stopSelf();
    }
    if (!live) stopSelf();
    return START_NOT_STICKY;
  }

  @Override public void onTaskRemoved(Intent root) { stopSelf(); }

  @Override public void onDestroy() {
    running = null;
    super.onDestroy();
  }

  private void show() {
    Context words = Language.of(this);
    getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("film", words.getString(R.string.film), NotificationManager.IMPORTANCE_LOW));
    PendingIntent stop = PendingIntent.getForegroundService(this, NOTICE, new Intent(this, Film.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
    startForeground(NOTICE, new Notification.Builder(this, "film")
      .setSmallIcon(R.drawable.film)
      .setContentTitle(words.getString(R.string.film_on))
      .setGroup("film") // not folded up with the floating room's
      .setContentIntent(PendingIntent.getActivity(this, NOTICE, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
      .setShowWhen(false)
      .setOngoing(true)
      .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.film), words.getString(R.string.film_off), stop).build())
      .build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
  }
}
