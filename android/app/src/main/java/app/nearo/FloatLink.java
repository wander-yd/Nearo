package app.nearo;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.io.IOException;
import java.util.Calendar;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The floating room's own line to Nearo (?float=1 in server.js), and what it says both people do.
 * The same as desktop/link.h does for Windows. All of it on the main thread, except waiting for answers.
 */
class FloatLink {
  interface Owner {
    void changed();
    /** This person, or the other one, did this: wave, heart, drink or surprised. */
    void reacted(boolean mine, String kind);
    /** The account no longer knows this phone. */
    void signedOut();
  }

  /** Someone, as the server tells it. */
  static class Person {
    long end, up, rest = 5 * 60_000, from; // as in public/turns.js
    String status = "here", emoji = "", words = "", name = "", act = "write"; // act: what they do during a focus
    JSONObject look, pet, own; // own: their own words for that, { emoji, words }
    boolean away, online, later;

    void read(JSONObject from) {
      end = from.optLong("end");
      up = from.optLong("up");
      rest = from.optLong("rest", 5 * 60_000);
      this.from = from.optLong("from");
      status = from.optString("status", "here");
      JSONObject custom = from.optJSONObject("custom");
      emoji = custom == null ? "" : custom.optString("emoji");
      words = custom == null ? "" : custom.optString("words");
      act = from.optString("act", "write");
      own = from.optJSONObject("own");
      if (!from.optString("name").isEmpty()) name = from.optString("name");
      if (from.has("look") && !from.isNull("look")) look = from.optJSONObject("look");
      if (from.has("pet")) pet = from.optJSONObject("pet");
      away = from.optBoolean("away");
      online = from.optBoolean("online");
      later = from.optBoolean("later");
    }

    /** idle, focus or break, as stateOf in public/turns.js. */
    String state(long now) { return end == 0 ? "idle" : end > now ? "focus" : now - end < rest ? "break" : "idle"; }
  }

  final Person me = new Person(), mate = new Person();
  boolean mateHere, connected;

  private final OkHttpClient client = new OkHttpClient.Builder()
    .connectTimeout(70, TimeUnit.SECONDS).readTimeout(70, TimeUnit.SECONDS) // the server may need a minute to wake up
    .pingInterval(40, TimeUnit.SECONDS) // notices a connection that died quietly
    .build();
  private final Handler main = new Handler(Looper.getMainLooper());
  private final SharedPreferences prefs;
  private final String site;
  private final Owner owner;
  private String token;
  private WebSocket socket;
  private JSONObject decor;
  private String weather = "clear", time = "auto"; // as chosen in Nearo
  private boolean wanted, mateLeft, first = true, unsent;
  private int seat, visit; // visit: answers for an older one are ignored
  private final ConnectivityManager networks;
  private final ConnectivityManager.NetworkCallback network = new ConnectivityManager.NetworkCallback() {
    @Override public void onAvailable(Network next) { main.post(() -> { if (wanted && !connected && pause > 1000) { main.removeCallbacks(again); again.run(); } }); }
  };
  private final Runnable again = this::connect;
  private boolean listening;
  private long pause = 1000, heldAt;
  private String held; // a wave or heart that waits until the focus ends

  FloatLink(Context context, Owner owner) {
    this.owner = owner;
    site = context.getString(R.string.site);
    prefs = context.getSharedPreferences("float", Context.MODE_PRIVATE);
    networks = context.getSystemService(ConnectivityManager.class);
    try { // as it was, until the server answers
      JSONObject kept = new JSONObject(prefs.getString("people", "{}"));
      if (kept.has("me")) me.read(kept.getJSONObject("me"));
      if (kept.has("mate")) mate.read(kept.getJSONObject("mate"));
      decor = kept.optJSONObject("decor");
      readAir(kept.optJSONObject("air"));
      seat = kept.optInt("seat");
      mateHere = System.currentTimeMillis() - kept.optLong("here") < 10 * 60_000; // as the server does when someone looks away
    } catch (JSONException broken) { /* starts empty */ }
  }

  /** See public/air.js. */
  private void readAir(JSONObject air) {
    if (air == null) return;
    weather = air.optString("weather", "clear");
    time = air.optString("time", "auto");
  }

  String weather() { return weather; }

  // ---- the connection
  void open(String token) {
    if (token == null || token.isEmpty()) { owner.signedOut(); return; }
    if (wanted && token.equals(this.token)) return;
    close(1000);
    this.token = token;
    wanted = true;
    pause = 1000;
    if (!listening) networks.registerDefaultNetworkCallback(network);
    listening = true;
    connect();
  }

  /** 4000 tells the server that it was switched off; otherwise this person only looks away. */
  void close(int why) {
    if (listening) networks.unregisterNetworkCallback(network);
    listening = false;
    wanted = false;
    visit++;
    main.removeCallbacksAndMessages(null);
    if (socket != null) socket.close(why, null);
    socket = null;
    connected = false;
  }

  private void connect() {
    int now = ++visit;
    String token = this.token;
    client.newCall(new Request.Builder().url(site + "/api/me").header("Authorization", "Bearer " + token).build()).enqueue(new okhttp3.Callback() {
      @Override public void onFailure(okhttp3.Call call, IOException failed) { later(now); }

      @Override public void onResponse(okhttp3.Call call, Response response) throws IOException {
        int status = response.code();
        String body = response.body().string();
        main.post(() -> {
          if (now != visit) return;
          if (status == 401) { owner.signedOut(); return; }
          try {
            if (status != 200) throw new JSONException("status " + status);
            enter(now, new JSONObject(body));
          } catch (JSONException odd) {
            Log.i("NearoFloat", "Not connected: " + odd.getMessage());
            later(now);
          }
        });
      }
    });
  }

  private void enter(int now, JSONObject profile) throws JSONException {
    if (!profile.optString("name").isEmpty() && !profile.isNull("name")) me.name = profile.getString("name");
    JSONObject pairing = profile.optJSONObject("pairing");
    JSONObject pair = pairing == null ? null : pairing.optJSONObject("pair");
    if (pair != null && !pair.isNull("name") && !pair.optString("name").isEmpty()) { mate.name = pair.optString("name"); owner.changed(); }
    String home = pairing == null || pairing.isNull("home") ? "" : pairing.optString("home");
    if (home.isEmpty()) throw new JSONException("no home");
    String id = prefs.getString("id", "");
    if (id.isEmpty()) prefs.edit().putString("id", id = UUID.randomUUID().toString().replace("-", "")).apply();
    Request request = new Request.Builder().url(site + "/r/" + home + "?float=1&id=" + id).header("Sec-WebSocket-Protocol", "nearo, " + token).build();
    socket = client.newWebSocket(request, new WebSocketListener() {
      @Override public void onOpen(WebSocket socket, Response response) {
        main.post(() -> { if (now == visit) { connected = true; pause = 1000; Log.i("NearoFloat", "connected"); } });
      }
      @Override public void onMessage(WebSocket socket, String text) {
        main.post(() -> {
          if (now != visit) return;
          try { hear(new JSONObject(text)); } catch (JSONException odd) { Log.i("NearoFloat", "Not understood: " + odd.getMessage()); }
        });
      }
      @Override public void onClosing(WebSocket socket, int code, String reason) {
        socket.close(1000, null);
        if (code == 4004) main.post(() -> { if (now == visit) close(1000); }); // the same account floats on another phone: until the next look
        else later(now);
      }
      @Override public void onFailure(WebSocket socket, Throwable failed, Response response) { later(now); }
    });
  }

  private void later(int now) {
    main.post(() -> {
      if (now != visit || !wanted) return;
      visit++; // whatever this one still says no longer counts
      connected = false;
      socket = null;
      main.postDelayed(again, pause);
      pause = Math.min(pause * 2, 30_000);
      owner.changed();
    });
  }

  // ---- what comes from Nearo
  private void hear(JSONObject news) throws JSONException {
    switch (news.optString("type")) {
      case "react" -> {
        String kind = news.optString("kind");
        if (news.optBoolean("mine")) owner.reacted(true, kind);
        else if (me.state(System.currentTimeMillis()).equals("focus") && !kind.equals("drink")) held = kind;
        else owner.reacted(false, kind);
      }
      case "pairing" -> { close(1000); wanted = true; connect(); }
      case "presence" -> {
        seat = news.optInt("seat") == 1 ? 1 : 0;
        boolean before = mateHere;
        long now = System.currentTimeMillis();
        JSONObject friend = news.optJSONObject("friend"), left = news.optJSONObject("left"), own = news.optJSONObject("me");
        if (news.optJSONObject("decor") != null) decor = news.getJSONObject("decor");
        readAir(news.optJSONObject("air"));
        mateLeft = friend == null && left != null;
        if (friend != null) mate.read(friend);
        else if (left != null) { mate.read(left); mate.end = 0; }
        mateHere = friend != null && (mate.online || (mate.away && mate.end > now));
        if (own != null) {
          if (!own.optBoolean("known") || unsent) sendMine(); // nobody told the server yet, or it was chosen without a connection
          else me.read(own);
          if (own.has("pet")) me.pet = own.optJSONObject("pet");
        }
        prefs.edit().putString("people", new JSONObject().put("me", write(me)).put("mate", write(mate)).put("decor", decor).put("seat", seat).put("here", mateHere ? now : 0).put("air", new JSONObject().put("weather", weather).put("time", time)).toString()).apply();
        owner.changed();
        if (mateHere && !before && !first && !me.state(now).equals("focus")) owner.reacted(true, "surprised");
        first = false;
      }
      default -> { }
    }
  }

  private static JSONObject write(Person who) throws JSONException {
    return turn(who).put("status", who.status).put("custom", custom(who)).put("name", who.name).put("look", who.look).put("pet", who.pet);
  }
  private static JSONObject turn(Person who) throws JSONException { return new JSONObject().put("end", who.end).put("up", who.up).put("rest", who.rest).put("from", who.from).put("act", who.act).put("own", who.own == null ? JSONObject.NULL : who.own); }
  private static Object custom(Person who) throws JSONException {
    return who.emoji.isEmpty() ? JSONObject.NULL : new JSONObject().put("emoji", who.emoji).put("words", who.words);
  }

  // ---- what goes to Nearo
  /** What this person does; during a focus, what they do meanwhile. */
  void choose(FloatActs.One one) {
    String state = me.state(System.currentTimeMillis());
    if (state.equals("focus")) { me.act = one.act(); me.own = one.own(); }
    else {
      if (state.equals("break")) me.end = 0; // picking a status ends the break
      me.status = one.act();
      if (one.own() != null) { me.emoji = one.own().optString("emoji"); me.words = one.own().optString("words"); }
    }
    say();
  }

  private void say() {
    sendMine();
    owner.changed();
  }

  // Starting and stopping, as public/turns.js and app.js do.
  private static final long MINUTE = 60_000, LONGEST = 240 * MINUTE;
  private long[] stopped; // the turn that was just stopped, and when
  /** no minutes: it counts up. */
  void begin(int minutes, int rest, boolean onHour, FloatActs.One meanwhile) {
    long now = System.currentTimeMillis();
    me.up = minutes == 0 ? now : 0;
    me.end = minutes == 0 ? now + LONGEST : stopAt(minutes, rest, onHour, now);
    me.from = minutes == 0 ? 0 : me.end - minutes * MINUTE;
    me.rest = (minutes == 0 ? 5 : rest) * MINUTE;
    me.act = meanwhile.act();
    me.own = meanwhile.own();
    stopped = null;
    say();
  }

  /** With the hour, it stops at the next break that is at least ten minutes away. */
  private static long stopAt(int minutes, int rest, boolean onHour, long now) {
    if (!onHour || 60 % (minutes + rest) != 0) return now + minutes * MINUTE;
    Calendar hour = Calendar.getInstance();
    hour.setTimeInMillis(now);
    hour.set(Calendar.MINUTE, 0);
    hour.set(Calendar.SECOND, 0);
    hour.set(Calendar.MILLISECOND, 0);
    long stop = hour.getTimeInMillis() + minutes * MINUTE;
    while (stop - now < 10 * MINUTE) stop += (minutes + rest) * MINUTE;
    return stop;
  }

  /** Counting up ends with a break. Anything else is a stop, which a slip can undo for a few seconds. */
  void stop() {
    long now = System.currentTimeMillis(), length = now - me.up;
    if (me.up > 0 && length >= MINUTE) {
      me.end = now;
      me.rest = (length <= 25 * MINUTE ? 5 : length <= 50 * MINUTE ? 8 : 10) * MINUTE;
    } else {
      stopped = new long[] { me.end, me.up, me.rest, me.from, now };
      me.end = 0;
    }
    me.up = me.from = 0;
    say();
  }

  boolean canUndo() { return stopped != null && System.currentTimeMillis() - stopped[4] < 8000 && me.end == 0; }

  void undo() {
    if (!canUndo()) return;
    me.end = stopped[0]; me.up = stopped[1]; me.rest = stopped[2]; me.from = stopped[3];
    stopped = null;
    say();
  }

  private void sendMine() {
    try { // without the look: the account knows it
      unsent = !send(turn(me).put("status", me.status).put("custom", me.status.equals("custom") ? custom(me) : JSONObject.NULL).put("name", me.name));
    } catch (JSONException never) { unsent = true; }
  }

  /** Waves or sends a heart; false when it cannot now. */
  boolean react(String kind) {
    long now = System.currentTimeMillis();
    if (now - heldAt < 3000) return false;
    try {
      if (!send(new JSONObject().put("react", kind))) return false;
    } catch (JSONException never) { return false; }
    heldAt = now;
    owner.reacted(true, kind);
    return true;
  }

  private boolean send(JSONObject message) { return connected && socket != null && socket.send(message.toString()); }

  // ---- what is shown
  /** What waited for the focus to end. */
  void letGo() {
    if (held == null || me.state(System.currentTimeMillis()).equals("focus")) return;
    String kind = held;
    held = null;
    owner.reacted(false, kind);
  }

  /** When someone's focus or break ends next, or 0. */
  long nextTurn() {
    long now = System.currentTimeMillis(), next = 0;
    for (Person who : new Person[] { me, mate }) {
      for (long at : new long[] { who.end, who.end + who.rest }) if (who.end > 0 && at > now && (next == 0 || at < next)) next = at;
    }
    return next;
  }

  /** Where the other one sits. mateAt: the place asked for, at an edge of the screen, or -1 for the usual one. */
  int matePlace(int mateAt) { return mateAt < 0 ? 1 - seat : mateAt; }

  /** Whoever picked no look yet gets that of their seat, so without one they keep it. */
  boolean canSwap() { return me.look != null && (!mateHere || mate.look != null); }

  /** Who sits there, or null for an animal. */
  Person in(int place, int mateAt) { return place != matePlace(mateAt) ? me : mateHere ? mate : null; }

  /** The friend is away and said what for: then the animal in their place thinks of it. */
  boolean mateSaid() { return !mateHere && mateLeft; }

  /** The scene as desktop/page/desk.js wants it. hours: the time of day by the clock. window: whether it has one, to see the weather in. mateAt: see matePlace. */
  String scene(String hours, boolean window, int mateAt) {
    String time = this.time.equals("auto") ? hours : this.time;
    try {
      long now = System.currentTimeMillis();
      boolean focus = me.state(now).equals("focus");
      JSONObject own = seatOf(me, now), other;
      if (mateHere) other = seatOf(mate, now);
      else {
        String plans = mateLeft && (mate.status.equals("sleep") || mate.status.equals("out")) ? mate.status : "";
        other = new JSONObject().put("pet", true).put("mine", me.pet == null ? JSONObject.NULL : me.pet).put("asleep", focus || plans.equals("sleep")).put("plans", plans);
      }
      return new JSONObject().put("time", time).put("weather", window ? weather : "clear").put("lampOn", !time.equals("day") || focus || (mateHere && mate.state(now).equals("focus")))
        .put("decor", decor == null ? JSONObject.NULL : decor)
        .put("seats", new org.json.JSONArray().put(matePlace(mateAt) == 0 ? other : own).put(matePlace(mateAt) == 0 ? own : other)).toString();
    } catch (JSONException never) {
      throw new IllegalStateException(never);
    }
  }

  private static JSONObject seatOf(Person who, long now) throws JSONException {
    String state = who.state(now);
    JSONObject seat = new JSONObject().put("look", who.look == null ? JSONObject.NULL : who.look).put("state", state.equals("focus") && who.away ? "phone" : state);
    if (state.equals("idle")) seat.put("kind", who.status).put("emoji", who.emoji);
    if (state.equals("focus")) seat.put("act", who.act).put("own", who.own == null ? JSONObject.NULL : who.own);
    return seat;
  }
}
