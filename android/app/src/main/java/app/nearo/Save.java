package app.nearo;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Puts one of someone's own photos among the phone's, in Pictures/Nearo; Android asks nothing for that. The page sends
 * { name, photo } to window.nearoSave, with the JPEG as base64 (public/photos.js).
 */
class Save {
  private static final int LARGEST = 20_000_000; // letters of base64; Nearo's photos have about two million at most

  static void listen(Context context, WebView web, String site) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
    Context app = context.getApplicationContext();
    WebViewCompat.addWebMessageListener(web, "nearoSave", Set.of(site), (view, message, origin, mainFrame, reply) -> {
      String text = message.getData();
      if (!mainFrame || text == null || text.length() > LARGEST) return;
      new Thread(() -> {
        boolean saved = false;
        try {
          JSONObject sent = new JSONObject(text);
          save(app.getContentResolver(), sent.getString("name").replaceAll("[^\\w.-]", ""), Base64.decode(sent.getString("photo"), Base64.DEFAULT));
          saved = true;
        } catch (JSONException | IOException | RuntimeException failed) {
          Log.i("Nearo", "Photo not saved: " + failed);
        }
        int says = saved ? R.string.saved : R.string.not_saved;
        new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(app, says, Toast.LENGTH_SHORT).show());
      }).start();
    });
  }

  private static void save(ContentResolver files, String name, byte[] photo) throws IOException {
    if (photo.length < 4 || photo[0] != (byte) 0xff || photo[1] != (byte) 0xd8) throw new IOException("no photo");
    ContentValues values = new ContentValues();
    values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
    values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Nearo");
    values.put(MediaStore.Images.Media.IS_PENDING, 1); // the gallery waits until it is whole
    Uri place = files.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
    if (place == null) throw new IOException("no place");
    try (OutputStream out = files.openOutputStream(place)) {
      if (out == null) throw new IOException("no file");
      out.write(photo);
    } catch (IOException | RuntimeException failed) {
      files.delete(place, null, null);
      throw failed;
    }
    values.clear();
    values.put(MediaStore.Images.Media.IS_PENDING, 0);
    files.update(place, values, null, null);
  }
}
