package app.nearo;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.util.Log;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Everything someone can do, as the card offers it. The page hands over what only it knows, each time Nearo is
 * opened (handCard in public/app.js): what was used last, the ones they wrote, how long they focus, and pictures
 * of them doing each thing. Until then there are icons in place of pictures. All of it stays on this phone.
 */
class FloatActs {
  private record Kind(String name, String icon, int text) { }
  // As in public/status.js, by the tab they stand under.
  static final int[] GROUPS = { R.string.group_recent, R.string.group_work, R.string.group_daily, R.string.group_fun, R.string.group_own };
  static final int OWN = GROUPS.length - 1; // the tab of the ones they wrote; the first tab has the ones used last
  private static final Kind[][] KINDS = {
    { new Kind("write", "📖", R.string.status_write), new Kind("laptop", "💻", R.string.status_laptop), new Kind("code", "⌨️", R.string.status_code),
      new Kind("read", "📚", R.string.status_read), new Kind("draw", "🎨", R.string.status_draw), new Kind("knit", "🧶", R.string.status_knit),
      new Kind("clean", "🧹", R.string.status_clean), new Kind("water", "🪴", R.string.status_water) },
    { new Kind("here", "🙂", R.string.status_here), new Kind("walk", "🚶", R.string.status_walk), new Kind("rest", "🛋️", R.string.status_rest),
      new Kind("nap", "💤", R.string.status_nap), new Kind("eat", "🍜", R.string.status_eat), new Kind("drink", "☕", R.string.status_drink),
      new Kind("cook", "🍲", R.string.status_cook), new Kind("sleep", "🌙", R.string.status_sleep), new Kind("out", "🧳", R.string.status_out) },
    { new Kind("game", "🎮", R.string.status_game), new Kind("music", "🎧", R.string.status_music), new Kind("guitar", "🎸", R.string.status_guitar),
      new Kind("gym", "💪", R.string.status_gym), new Kind("yoga", "🧘", R.string.status_yoga), new Kind("bath", "🛁", R.string.status_bath),
      new Kind("phone", "📱", R.string.status_phone) },
  };
  private static final Set<String> STOPS = Set.of("here", "rest", "phone", "sleep", "out"); // not during a focus: they mean it stopped
  private static final int SEEN = 8; // how many the first tab has

  /** One thing to do. own: their own words for it, { emoji, words, does }, where does names the picture that fits. */
  record One(String act, JSONObject own) {
    static One of(JSONObject from) { return new One(from.optString("act"), from.optJSONObject("own")); }

    boolean same(String other, String emoji, String words) {
      return act.equals(other) && (own == null || own.optString("emoji").equals(emoji) && own.optString("words").equals(words));
    }
    String icon() { return own == null ? FloatActs.icon(act, "🙂") : own.optString("emoji"); }
    String name(Context context) { return own == null ? FloatActs.name(context, act) : own.optString("words").isEmpty() ? icon() : own.optString("words"); }
    String picture() { return own == null ? act : own.optString("does"); }
    @Override public boolean equals(Object other) { return other instanceof One one && same(one.act, one.own == null ? "" : one.own.optString("emoji"), one.own == null ? "" : one.own.optString("words")); }
    @Override public int hashCode() { return Objects.hash(act); }
  }

  private List<One> now = plain("here", "rest", "laptop", "eat", "phone", "read", "game", "out");
  private List<One> focus = plain("write", "code", "read", "laptop", "draw", "music", "gym", "yoga");
  private List<One> own = new ArrayList<>();
  private final Map<String, Bitmap> pictures = new HashMap<>();
  One meanwhile = new One("write", null); // what they do during a focus
  int minutes = 25, rest = 5; // the rhythm chosen last; no minutes means counting up
  boolean onHour;

  FloatActs(Context context) {
    try {
      if (file(context, "card").exists()) read(new JSONObject(text(file(context, "card"))));
    } catch (IOException | JSONException odd) { Log.i("NearoFloat", "No choices from Nearo: " + odd.getMessage()); }
    try {
      if (file(context, "tiles").exists()) cut(text(file(context, "tiles")));
    } catch (IOException | IllegalArgumentException odd) { Log.i("NearoFloat", "No pictures from Nearo: " + odd.getMessage()); }
  }

  // ---- from the page, which runs in the other process
  /** what: "card" with { rhythm, onHour, act, now, focus, own }, or "tiles" with the names and a strip of square pictures as a PNG. */
  static void keep(Context context, String what, String text) {
    try {
      File part = file(context, what + "-part");
      Files.write(part.toPath(), text.getBytes(StandardCharsets.UTF_8));
      if (!part.renameTo(file(context, what))) throw new IOException("not renamed");
    } catch (IOException full) {
      Log.w("Nearo", "The card goes without: " + full);
    }
  }

  private static File file(Context context, String what) { return new File(context.getFilesDir(), "floating-" + what); }
  private static String text(File file) throws IOException { return new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8); }

  private void read(JSONObject all) throws JSONException {
    List<One> now = list(all.getJSONArray("now")), focus = list(all.getJSONArray("focus"));
    own = list(all.getJSONArray("own"));
    if (!now.isEmpty()) this.now = now;
    if (!focus.isEmpty()) this.focus = focus;
    meanwhile = One.of(all.getJSONObject("act"));
    minutes = all.getJSONArray("rhythm").getInt(0);
    rest = all.getJSONArray("rhythm").getInt(1);
    onHour = all.optBoolean("onHour");
  }

  /** Without those that this app does not know yet. */
  private static List<One> list(JSONArray from) throws JSONException {
    List<One> all = new ArrayList<>();
    for (int i = 0; i < from.length(); i++) {
      One one = One.of(from.getJSONObject(i));
      if (one.own != null || kind(one.act) != null) all.add(one);
    }
    return all;
  }

  private void cut(String text) {
    int space = text.indexOf(' ');
    String[] names = text.substring(0, space).split(",");
    byte[] png = Base64.decode(text.substring(space + 1), Base64.DEFAULT);
    Bitmap strip = BitmapFactory.decodeByteArray(png, 0, png.length);
    if (strip == null || strip.getWidth() != strip.getHeight() * names.length) throw new IllegalArgumentException("not a strip");
    int size = strip.getHeight();
    for (int i = 0; i < names.length; i++) pictures.put(names[i], Bitmap.createBitmap(strip, i * size, 0, size, size));
  }

  // ---- for the card
  List<One> under(int tab, boolean busy) {
    if (tab == 0) return busy ? focus : now;
    if (tab == OWN) return own;
    List<One> all = new ArrayList<>();
    for (Kind kind : KINDS[tab - 1]) if (!busy || !STOPS.contains(kind.name)) all.add(new One(kind.name, null));
    return all;
  }

  /** The picture of them doing it, or null. */
  Bitmap picture(One one) { return pictures.get(one.picture()); }

  /** What was used last comes first, but nothing moves while it is among those shown anyway. The page does the same. */
  void used(One one, boolean busy) {
    if (busy) meanwhile = one;
    List<One> list = busy ? focus : now;
    if (list.contains(one) || (!busy && one.own != null)) return;
    list.add(0, one);
    if (list.size() > SEEN) list.remove(SEEN);
  }

  private static List<One> plain(String... names) {
    List<One> all = new ArrayList<>();
    for (String name : names) all.add(new One(name, null));
    return all;
  }

  private static Kind kind(String name) {
    for (Kind[] group : KINDS) for (Kind kind : group) if (kind.name.equals(name)) return kind;
    return null;
  }
  static String icon(String name, String other) { Kind kind = kind(name); return kind == null ? other : kind.icon; }
  static String name(Context context, String name) { Kind kind = kind(name); return kind == null ? "" : context.getString(kind.text); }
}
