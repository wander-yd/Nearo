package app.nearo;

import android.content.Context;
import android.util.Base64;
import android.util.Log;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.Comparator;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The room's own page, the one the Windows program shows (desktop/page). The site hands it out, so new people
 * and furniture need no new app. Also keeps the pictures that power saving shows.
 */
class FloatRoom {
  private static final int KNOWS = 5; // as BUILD in desktop/main.cpp: the newest kind of page this app can talk to
  private static final int KEPT = 40;
  private static final String FIRST_SCRIPT = "<script>";
  // The page talks to the Windows program; here it finds this app in the same place.
  private static final String BRIDGE = """
    <script>
    (window.chrome ??= {}).webview = { postMessage: text => Float.tell(text), addEventListener() {} };
    for (const wrong of ['error', 'unhandledrejection']) addEventListener(wrong, event => Float.tell('failed ' + (event.message ?? event.reason)));
    if (!location.search.includes('saver=1')) {
      const room = document.getElementById('room'), wait = setInterval(() => {
        if (room.dataset.kind === 'pictures') Float.tell('failed no 3D'); else if (!room.dataset.drawn) return;
        else Float.tell('drawn');
        clearInterval(wait);
      }, 100);
    }
    </script>
    """;

  private final Context context;
  private final File file, pictures;
  private JSONObject files; // only while a page is open
  private String hash;

  FloatRoom(Context context) {
    this.context = context;
    file = new File(context.getFilesDir(), "room.json");
    pictures = new File(context.getCacheDir(), "float");
  }

  /** Which room it is, or null when there is none yet. */
  synchronized String hash() {
    if (hash == null && file.exists()) read();
    return hash;
  }

  private synchronized JSONObject read() {
    try {
      JSONObject all = new JSONObject(new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8));
      files = check(all);
      hash = all.getString("hash");
    } catch (IOException | JSONException broken) {
      drop();
    }
    return files;
  }

  private static JSONObject check(JSONObject all) throws JSONException {
    if (!all.getString("hash").matches("[0-9a-f]{12}")) throw new JSONException("hash");
    if (all.getInt("needs") > KNOWS) throw new JSONException("needs a newer app");
    JSONObject files = all.getJSONObject("files");
    files.getString("/desk.js");
    if (!files.getString("/index.html").contains(FIRST_SCRIPT)) throw new JSONException("index.html");
    return files;
  }

  /** Asks the site for a newer room. Not for the main thread. Returns whether there is one. */
  boolean renew(String site) {
    try {
      String have = hash();
      HttpURLConnection connection = (HttpURLConnection) new URL(site + "/app/room.json" + (have == null ? "" : "?have=" + have)).openConnection();
      connection.setConnectTimeout(70_000);
      connection.setReadTimeout(70_000);
      if (connection.getResponseCode() != 200) return false;
      byte[] body;
      try (InputStream in = connection.getInputStream(); ByteArrayOutputStream all = new ByteArrayOutputStream()) {
        byte[] some = new byte[16_384];
        for (int n; (n = in.read(some)) > 0;) all.write(some, 0, n);
        body = all.toByteArray();
      }
      check(new JSONObject(new String(body, StandardCharsets.UTF_8)));
      File part = new File(context.getFilesDir(), "room.part");
      Files.write(part.toPath(), body);
      synchronized (this) {
        Files.move(part.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING);
        files = null;
        hash = null;
      }
      return true;
    } catch (IOException | JSONException later) {
      Log.i("NearoFloat", "No new room: " + later);
      return false;
    }
  }

  /** It does not work here: the next one from the site may. */
  synchronized void drop() {
    file.delete();
    files = null;
    hash = null;
  }

  /** One file of the page, or null. Called by the web view's own threads. */
  synchronized InputStream open(String path) {
    JSONObject all = files == null ? read() : files;
    String text = all == null ? null : all.optString(path, null);
    if (text == null) return null;
    if (path.equals("/index.html")) text = text.replaceFirst(FIRST_SCRIPT, java.util.regex.Matcher.quoteReplacement(BRIDGE + FIRST_SCRIPT));
    return new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8));
  }

  /** The page is closed: its text needn't stay in memory. */
  synchronized void rest() { files = null; }

  // ---- pictures
  String key(String look, String scene) {
    try {
      byte[] all = MessageDigest.getInstance("SHA-256").digest((hash() + look + scene).getBytes(StandardCharsets.UTF_8));
      StringBuilder key = new StringBuilder();
      for (int i = 0; i < 12; i++) key.append(String.format("%02x", all[i]));
      return key.toString();
    } catch (NoSuchAlgorithmException never) {
      throw new IllegalStateException(never);
    }
  }

  File picture(String key) { return new File(pictures, key + ".png"); }

  boolean store(String key, String base64) {
    if (!key.matches("[0-9a-f]{24}")) return false;
    try {
      Files.createDirectories(pictures.toPath());
      Files.write(picture(key).toPath(), Base64.decode(base64, Base64.DEFAULT));
    } catch (IOException | IllegalArgumentException failed) {
      Log.w("NearoFloat", "The picture cannot be kept", failed);
      picture(key).delete();
      return false;
    }
    File[] all = pictures.listFiles();
    if (all != null && all.length > KEPT) {
      Arrays.sort(all, Comparator.comparingLong(File::lastModified));
      for (int i = 0; i < all.length - KEPT; i++) all[i].delete();
    }
    return true;
  }
}
