package app.nearo;

import android.app.LocaleManager;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.os.LocaleList;
import android.util.Log;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Set;

/**
 * What the app itself writes is in the language chosen in Nearo, not in the phone's. Android 13 keeps one for each
 * app, but only tells windows of the page's kind when it changes, so what runs behind other apps asks here.
 */
class Language {
  private static File file(Context context) { return new File(context.getFilesDir(), "language"); } // both processes see it

  private static String chosen(Context context) {
    try {
      return new String(Files.readAllBytes(file(context).toPath()), StandardCharsets.UTF_8);
    } catch (IOException never) {
      return "";
    }
  }

  /** The page says it whenever it opens. True if it is a new one. */
  static boolean choose(Context context, String tag) {
    if (!Set.of("zh-Hans", "zh-Hant", "en").contains(tag) || tag.equals(chosen(context))) return false;
    try {
      Files.write(file(context).toPath(), tag.getBytes(StandardCharsets.UTF_8));
    } catch (IOException full) {
      Log.w("Nearo", "The language stays", full);
      return false;
    }
    if (Build.VERSION.SDK_INT >= 33) context.getSystemService(LocaleManager.class).setApplicationLocales(LocaleList.forLanguageTags(tag));
    return true;
  }

  /** The same context, whose words are in that language. */
  static Context of(Context context) {
    String tag = chosen(context);
    if (tag.isEmpty()) return context;
    Configuration only = new Configuration();
    only.setLocales(LocaleList.forLanguageTags(tag));
    return context.createConfigurationContext(only);
  }
}
