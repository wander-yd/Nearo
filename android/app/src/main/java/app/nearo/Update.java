package app.nearo;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.util.Log;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Keeps this app itself up to date. The site carries the newest APK; the app
 * fetches it while open and installs it once it is off screen, because
 * installing closes the app. Android accepts it only if signed with the same key.
 */
public class Update extends BroadcastReceiver {
  private static final long EVERY = 6 * 60 * 60_000;
  private static long checked;
  private static boolean busy;
  /** Set when Android wants a tap before it installs; shown when Nearo is next opened. */
  private static Intent question;

  static synchronized void check(Context context) {
    if (busy || (checked != 0 && System.currentTimeMillis() - checked < EVERY)) return;
    busy = true;
    Context app = context.getApplicationContext();
    new Thread(() -> {
      try {
        String site = app.getString(R.string.site);
        long latest;
        try (InputStream in = get(site + "/app/version.json")) {
          latest = new JSONObject(new String(in.readAllBytes(), StandardCharsets.UTF_8)).getLong("versionCode");
        }
        if (latest > current(app)) {
          File part = new File(app.getCacheDir(), "update.part");
          try (InputStream in = get(site + "/app/nearo.apk")) {
            Files.copy(in, part.toPath(), StandardCopyOption.REPLACE_EXISTING);
          }
          Files.move(part.toPath(), file(app).toPath(), StandardCopyOption.REPLACE_EXISTING);
        } else {
          file(app).delete();
        }
        checked = System.currentTimeMillis();
      } catch (IOException | JSONException | android.content.pm.PackageManager.NameNotFoundException later) {
        // Offline or the site is waking up: the next check tries again.
      } finally {
        busy = false;
      }
    }).start();
  }

  static void installIfReady(Context context) {
    Context app = context.getApplicationContext();
    Log.i("Nearo", "Update waiting: " + file(app).exists() + (busy ? ", busy" : "") + (question != null ? ", asked" : ""));
    if (busy || question != null || !file(app).exists()) return;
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
        apk.delete(); // fetched again if this does not work out
        session.commit(PendingIntent.getBroadcast(app, 1, new Intent(app, Update.class),
            PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT).getIntentSender());
      } catch (IOException | RuntimeException failed) {
        Log.w("Nearo", "The update could not start", failed);
        apk.delete();
      } finally {
        busy = false;
      }
    }).start();
  }

  /** Android's own "update this app?" screen, if it asked for one. */
  static Intent takeQuestion() {
    Intent ask = question;
    question = null;
    return ask;
  }

  @Override public void onReceive(Context context, Intent intent) {
    int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    Log.i("Nearo", "Update: " + status + " " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
      question = intent.getParcelableExtra(Intent.EXTRA_INTENT);
    }
  }

  private static File file(Context context) {
    return new File(context.getCacheDir(), "update.apk");
  }

  private static long current(Context context) throws android.content.pm.PackageManager.NameNotFoundException {
    return context.getPackageManager().getPackageInfo(context.getPackageName(), 0).getLongVersionCode();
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
