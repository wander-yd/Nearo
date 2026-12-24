package app.nearo;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Keeps this app itself up to date. The site carries the newest APK; the app fetches it while open and installs
 * it once it is off screen, because installing closes the app. Android accepts it only if signed with the same key.
 *
 * Some phones don't let an app do that quietly: Xiaomi's refuse it without a word, and Android itself wants to be
 * asked the first time. There Nearo shows a button (MainActivity), and the phone's own installer does the rest.
 */
public class Update extends BroadcastReceiver {
  static final String TYPE = "application/vnd.android.package-archive";
  private static final long EVERY = 6 * 60 * 60_000;
  private static final String REFUSED = "refused"; // the version that could not be installed quietly
  private static long checked;
  private static boolean busy;

  /** then runs on the main thread when there may be an update to show. */
  static synchronized void check(Activity activity, Runnable then) {
    if (busy || (checked != 0 && System.currentTimeMillis() - checked < EVERY)) return;
    busy = true;
    Context app = activity.getApplicationContext();
    new Thread(() -> {
      try {
        String site = app.getString(R.string.site);
        ByteArrayOutputStream text = new ByteArrayOutputStream();
        try (InputStream in = get(site + "/app/version.json")) {
          for (int next; (next = in.read()) >= 0;) text.write(next); // readAllBytes needs Android 13
        }
        long latest = new JSONObject(text.toString("UTF-8")).getLong("versionCode");
        if (latest <= current(app)) file(app).delete();
        else if (latest != waiting(app)) {
          File part = new File(app.getCacheDir(), "update.part");
          try (InputStream in = get(site + "/app/nearo.apk")) {
            Files.copy(in, part.toPath(), StandardCopyOption.REPLACE_EXISTING);
          }
          Files.move(part.toPath(), file(app).toPath(), StandardCopyOption.REPLACE_EXISTING);
        }
        checked = System.currentTimeMillis();
      } catch (IOException | JSONException later) {
        // Offline or the site is waking up: the next check tries again.
      } finally {
        busy = false;
      }
      activity.runOnUiThread(then);
    }).start();
  }

  /** Installs it without a tap, where the phone allows that. */
  static void installIfReady(Context context) {
    Context app = context.getApplicationContext();
    long version = waiting(app);
    Log.i("Nearo", "Update waiting: " + version + (busy ? ", busy" : "") + (needsTap(app) ? ", needs a tap" : ""));
    if (busy || version <= current(app) || needsTap(app)) return;
    busy = true;
    new Thread(() -> {
      File apk = file(app);
      PackageInstaller installer = app.getPackageManager().getPackageInstaller();
      PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
      params.setAppPackageName(app.getPackageName());
      params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
      try (PackageInstaller.Session session = installer.openSession(installer.createSession(params))) {
        try (OutputStream out = session.openWrite("nearo", 0, apk.length())) {
          Files.copy(apk.toPath(), out);
          session.fsync(out);
        }
        session.commit(PendingIntent.getBroadcast(app, 1, new Intent(app, Update.class).putExtra(REFUSED, version),
            PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT).getIntentSender());
      } catch (IOException | RuntimeException failed) {
        Log.w("Nearo", "The update could not start", failed);
        refused(app, version);
      } finally {
        busy = false;
      }
    }).start();
  }

  /** Whether an update is waiting that only a tap can install. */
  static boolean needsTap(Context context) {
    long version = waiting(context);
    return version > current(context) && ("xiaomi".equalsIgnoreCase(Build.MANUFACTURER) || version == prefs(context).getLong(REFUSED, 0));
  }

  /** The phone's own installer, with the waiting update. */
  static Intent installer() {
    return new Intent(Intent.ACTION_VIEW).setDataAndType(Shot.UPDATE, TYPE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
  }

  @Override public void onReceive(Context context, Intent intent) {
    int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    Log.i("Nearo", "Update: " + status + " " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
    if (status == PackageInstaller.STATUS_SUCCESS) return;
    refused(context, intent.getLongExtra(REFUSED, 0));
    // Android would ask in a window of its own, which the button replaces.
    int session = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1);
    if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) return;
    try {
      context.getPackageManager().getPackageInstaller().abandonSession(session);
    } catch (RuntimeException gone) { /* it is over already */ }
  }

  private static void refused(Context context, long version) { prefs(context).edit().putLong(REFUSED, version).commit(); }

  private static SharedPreferences prefs(Context context) { return context.getSharedPreferences("update", Context.MODE_PRIVATE); }

  static File file(Context context) {
    return new File(context.getCacheDir(), "update.apk");
  }

  /** The version of the update that was fetched, or 0. */
  private static long waiting(Context context) {
    if (!file(context).exists()) return 0;
    PackageInfo info = context.getPackageManager().getPackageArchiveInfo(file(context).getPath(), 0);
    return info == null ? 0 : info.getLongVersionCode();
  }

  private static long current(Context context) {
    try {
      return context.getPackageManager().getPackageInfo(context.getPackageName(), 0).getLongVersionCode();
    } catch (PackageManager.NameNotFoundException never) {
      throw new IllegalStateException(never);
    }
  }

  private static InputStream get(String address) throws IOException {
    HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
    connection.setUseCaches(false);
    connection.setConnectTimeout(70_000);
    connection.setReadTimeout(70_000);
    if (connection.getResponseCode() != 200) throw new IOException("status " + connection.getResponseCode());
    return connection.getInputStream();
  }
}
