package app.nearo;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.input.InputManager;
import android.media.AudioManager;
import android.media.AudioPlaybackConfiguration;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.WindowManager.LayoutParams;
import android.view.animation.AccelerateInterpolator;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.RemoteViews;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;
import java.util.Calendar;
import java.util.List;
import java.util.Map;

/**
 * The two of them over other apps. Drag them anywhere: near the bottom of the screen they sit down on its edge.
 * Pinch to size, tap for the card, drop them on the ✕ at the top to put them away. Pushed into the left or right
 * edge, half of them stays in sight, or only a tab (FloatTab.java); a tap brings them back to where they were.
 * It shows what Nearo says both people do (FloatLink.java). Everything stops, the connection too, while the
 * phone is locked, Nearo itself is open or it is put away; then the notification and the switch in the phone's
 * quick settings (FloatTile.java) bring it back. Switched on and off by Floating.java.
 */
public class FloatService extends Service {
  static final int SMALLEST = 80, LARGEST = 360, USUAL = 220; // dp for the whole room's width
  private static final int NORMAL = 232; // that width in room pixels; the two people alone are less wide
  private static final double STEP = Math.PI / 20;
  static final String SHOW = "show", HIDE = "hide", OFF = "off", AWAY = "away", BACK = "back", WORDS = "words"; // WORDS: in another language now
  private static final String TOUCH_AGAIN = "touch", WAVE = "wave";
  private static final int HALF = 1, TAB = 2;
  private static final int NOTICE = 7; // TimerEnd has 1
  private static final long ROOM_AGE = 6 * 3600_000; // how often to ask for a newer room
  private static final Map<String, String> REACTIONS = Map.of("wave", "👋", "heart", "❤️", "drink", "☕", "surprised", "❗");

  FloatLink link;
  String look;
  boolean saver;
  int size, opacity;
  private boolean through;
  private boolean sits; // on the bottom edge, or where they were left
  private int angle, x, y, roomWidth = NORMAL, roomHeight = 226;

  private SharedPreferences prefs;
  private Context windows; // what windows and their views are made with
  private WindowManager manager;
  private LayoutParams place;
  private FrameLayout room;
  private FloatRoom files;
  private FloatPicture sheet;
  private FloatWeather weather;
  private Home home;
  private boolean sky; // the weather shows; the choice in Nearo stays as it is
  private boolean always, covered; // always: over every app; covered: another app is open and it stays on the home screen
  private FloatPage live, painter; // painter draws the next picture for power saving
  private boolean liveDrawn, renewing;
  private int[] heads; // of the live room
  private String shown = "", painting, cannot; // the scene on the screen, the picture being drawn, the one that failed
  private int failures; // of that one, in a row
  private long again; // when to try it once more
  private long renewed, opened; // when the room was looked for, and when a tap opened Nearo
  private FloatBubbles bubbles; // what the two do
  private String overHeads = "";
  private String bubble; // a wave or a heart, for a moment, in the place of the other one
  private boolean bubbleMine;
  private int tuck, side = 1; // tuck: 0 free, HALF or TAB; side: -1 at the left edge, 1 at the right
  private int mateAt = -1, mateShown = -1; // where the other one sits to stay in sight, and in what is on the screen now; see FloatLink.matePlace
  private FloatTab tab;
  private FloatCard card;
  private long cardClosed;
  private View bin;
  private boolean asleep = true, inside, away; // inside: Nearo itself is open; away: put away
  private View undo; // "bring back", for a moment after it was put away
  private AudioManager audio;
  private String noticed = ""; // what the notification says
  private final Handler clock = new Handler(Looper.getMainLooper());
  private final Runnable minute = new Runnable() {
    @Override public void run() {
      clock.removeCallbacks(this);
      link.letGo();
      showScene();
      if (card != null) card.refresh();
      long turn = link.nextTurn() - System.currentTimeMillis();
      clock.postDelayed(this, turn > 0 ? Math.min(turn + 200, 60_000) : 60_000);
    }
  };
  private final BroadcastReceiver screen = new BroadcastReceiver() {
    @Override public void onReceive(Context context, Intent intent) { settle(); }
  };

  @Override public IBinder onBind(Intent intent) { return null; }

  @Override public void onCreate() {
    super.onCreate();
    WebView.setDataDirectorySuffix("float"); // this process has its own
  }

  @Override public int onStartCommand(Intent intent, int flags, int id) {
    String wish = intent == null ? "" : String.valueOf(intent.getAction()); // null: Android started it again
    away = Floating.isAway(this);
    if (!wish.equals(OFF)) notice(true);
    if (!Floating.isOn(this)) { end(); return START_NOT_STICKY; }
    if (room == null) begin();
    if (wish.equals(SHOW) || wish.equals(HIDE)) prefs.edit().putBoolean("inside", inside = wish.equals(HIDE)).apply();
    if (wish.equals(TOUCH_AGAIN)) { through = false; apply(); }
    if (wish.equals(SHOW) && SystemClock.elapsedRealtime() - opened < 1000) { // just after unlocking, Android may send it straight back
      opened = 0;
      clock.postDelayed(this::comeForward, 700);
    }
    if (wish.equals(WORDS)) closeCard();
    if (wish.equals(AWAY)) putAway();
    if (wish.equals(BACK)) bringBack();
    if (wish.equals(WAVE)) react("wave");
    if (Music.KEYS.containsKey(wish)) music(wish);
    settle();
    notice(false);
    return START_STICKY;
  }

  /** Switched off. Nearo's settings switch it on again. */
  void end() {
    Floating.switchOff(this);
    if (link != null) link.close(4000);
    stopSelf();
  }

  private void begin() {
    prefs = getSharedPreferences("float", MODE_PRIVATE);
    if (!prefs.contains("sits")) prefs.edit().putBoolean("sits", true).putString("look", "duo").apply(); // until version 6 it was a room anywhere on the screen
    look = prefs.getString("look", "duo");
    sits = prefs.getBoolean("sits", true);
    y = prefs.getInt("y", 0);
    always = prefs.getBoolean("always", true);
    sky = prefs.getBoolean("sky", true);
    home = new Home(this);
    inside = prefs.getBoolean("inside", false);
    saver = prefs.getBoolean("saver", true);
    size = prefs.getInt("size", USUAL);
    opacity = prefs.getInt("opacity", 100);
    angle = prefs.getInt("angle-" + look, look.equals("duo") ? 5 : 0);
    windows = createDisplayContext(getSystemService(android.hardware.display.DisplayManager.class).getDisplay(android.view.Display.DEFAULT_DISPLAY))
      .createWindowContext(LayoutParams.TYPE_APPLICATION_OVERLAY, null);
    manager = windows.getSystemService(WindowManager.class);
    windows.registerComponentCallbacks(turns);
    room = new Room(windows);
    room.setContentDescription("Nearo");
    sheet = new FloatPicture(windows);
    files = new FloatRoom(this);
    link = new FloatLink(this, new People());
    audio = getSystemService(AudioManager.class);
    audio.registerAudioPlaybackCallback(sounds, clock);
    weather = new FloatWeather(windows);
    room.addView(sheet, new FrameLayout.LayoutParams(-1, -1));
    room.addView(weather, new FrameLayout.LayoutParams(-1, -1));
    bubbles = new FloatBubbles(windows);
    room.addView(bubbles, new FrameLayout.LayoutParams(-1, -1));
    place = window(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCH_MODAL);
    Rect whole = bounds();
    x = prefs.getInt("x", whole.width() - px(size) - px(8));
    room.setVisibility(View.GONE);
    room.setOnApplyWindowInsetsListener((view, insets) -> { // a game may hide the phone's own buttons
      boolean now = insets.isVisible(WindowInsets.Type.navigationBars());
      if (now != buttonsShown) { buttonsShown = now; clock.post(() -> { if (room != null) apply(); }); }
      return insets;
    });
    tuck = prefs.getInt("tuck", 0);
    if (tuck != 0) { side = prefs.getInt("side", 1); mateAt = prefs.getInt("mateAt", -1); y = prefs.getInt("tuckY", y); sits = prefs.getBoolean("tuckSits", sits); }
    keepOnScreen();
    manager.addView(room, place);
    sheet.turnTo(angle);
    IntentFilter changes = new IntentFilter(Intent.ACTION_SCREEN_OFF);
    changes.addAction(Intent.ACTION_SCREEN_ON);
    changes.addAction(Intent.ACTION_USER_PRESENT);
    registerReceiver(screen, changes);
  }

  private LayoutParams window(int flags) {
    LayoutParams params = new LayoutParams(0, 0, LayoutParams.TYPE_APPLICATION_OVERLAY,
      flags | LayoutParams.FLAG_LAYOUT_NO_LIMITS | LayoutParams.FLAG_HARDWARE_ACCELERATED, PixelFormat.TRANSLUCENT);
    params.gravity = Gravity.TOP | Gravity.LEFT;
    params.layoutInDisplayCutoutMode = LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
    params.setFitInsetsTypes(0); // x and y count from the corner of the screen, not from under the status bar
    params.setTitle("Nearo Float");
    return params;
  }

  @Override public void onDestroy() {
    clock.removeCallbacksAndMessages(null);
    if (room != null) {
      unregisterReceiver(screen);
      windows.unregisterComponentCallbacks(turns);
      audio.unregisterAudioPlaybackCallback(sounds);
      clearUndo.run();
      closeCard();
      stopDrop();
      showBin(false);
      closeLive();
      closePainter();
      link.close(1000);
      if (tab != null) manager.removeView(tab);
      tab = null;
      manager.removeView(room);
      room = null;
    }
    super.onDestroy();
  }

  // ---- the card's choices
  void setLook(String next) {
    look = next;
    angle = prefs.getInt("angle-" + look, look.equals("duo") ? 5 : 0);
    prefs.edit().putString("look", look).apply();
    sheet.turnTo(angle);
    closeLive();
    showScene();
  }

  void setSaver(boolean next) {
    if (saver == next) return;
    saver = next;
    prefs.edit().putBoolean("saver", saver).apply();
    if (saver) closeLive();
    showScene();
  }

  void setSize(int next) { size = Math.max(SMALLEST, Math.min(LARGEST, next)); prefs.edit().putInt("size", size).apply(); apply(); }

  void setOpacity(int next) { opacity = next; prefs.edit().putInt("opacity", opacity).apply(); apply(); }

  void turn(int steps) {
    angle += steps;
    prefs.edit().putInt("angle-" + look, angle).apply();
    if (live != null) live.say("turn " + steps * STEP);
    sheet.turnTo(angle);
    if (live == null) standsOn(sheet.foot());
    bubbles();
  }

  boolean sky() { return sky; }

  void setSky(boolean next) {
    sky = next;
    prefs.edit().putBoolean("sky", sky).apply();
    showScene();
  }

  /** Over every app, or only on the home screen. */
  boolean always() { return always || !Home.mayAsk(this); }

  void setAlways(boolean next) {
    always = next;
    prefs.edit().putBoolean("always", always).apply();
    if (!always && !Home.mayAsk(this)) {
      closeCard();
      startActivity(Home.settings(this));
      Toast.makeText(this, words(R.string.float_allow), Toast.LENGTH_LONG).show();
    }
    looking.run();
  }

  /** Asks again and again while it matters: Android tells nobody when an app opens. */
  private final Runnable looking = new Runnable() {
    @Override public void run() {
      clock.removeCallbacks(this);
      if (asleep || always) { cover(false); return; }
      if (Home.mayAsk(FloatService.this)) cover(!home.shows());
      clock.postDelayed(this, 700);
    }
  };

  private void cover(boolean now) {
    if (covered == now) return;
    covered = now;
    Log.i("NearoFloat", now ? "covered" : "uncovered");
    if (now) { closeCard(); hideBubble.run(); }
    show(!asleep && !covered);
    if (!asleep && !covered) minute.run();
  }

  private void show(boolean on) {
    boolean small = tuck == TAB && !held;
    if (on && small && tab == null) {
      tab = new FloatTab(windows, room);
      tab.setContentDescription("Nearo");
      manager.addView(tab, tabPlace());
    }
    if (tab != null && !held && !(on && small)) { manager.removeView(tab); tab = null; }
    if (tab != null) tab.setAlpha(held ? 0 : 1); // it stays under the finger that pulls them out
    room.setVisibility(on && !small ? View.VISIBLE : View.GONE);
    weather();
    bubbles();
    if (live == null) return;
    if (on && !small) { live.resumeTimers(); live.onResume(); } else { live.onPause(); live.pauseTimers(); }
  }

  /** The cabin has a window for it. */
  private void weather() {
    boolean window = look.equals("cabin");
    weather.show(window || !sky ? "clear" : link.weather(), !asleep && !covered);
    weather.fit(roomWidth, roomHeight, foot);
  }

  /** Taps go to what is behind, until the notification's button brings them back. */
  void tapThrough() {
    through = true;
    closeCard();
    apply();
    notice(false);
    Toast.makeText(this, words(R.string.float_untouched), Toast.LENGTH_LONG).show();
  }

  // ---- put away and back
  void putAway() {
    closeCard();
    Floating.setAway(this, away = true);
    settle();
    closeLive();
    notice(false);
    FloatTile.refresh(this);
    if (!inside) offerUndo();
  }

  private void bringBack() {
    clearUndo.run();
    Floating.setAway(this, away = false);
    keepOnScreen();
    apply();
    settle();
    notice(false);
    FloatTile.refresh(this);
  }

  private void offerUndo() {
    clearUndo.run();
    LinearLayout bar = new LinearLayout(windows);
    bar.setGravity(Gravity.CENTER_VERTICAL);
    bar.setPadding(px(20), 0, px(8), 0);
    bar.setBackground(FloatCard.shape(FloatCard.PAPER, (float) px(26)));
    TextView words = new TextView(windows), back = new TextView(windows);
    words.setText(words(R.string.float_away));
    words.setTextColor(FloatCard.TEXT);
    back.setText(words(R.string.float_bring));
    back.setTextColor(FloatCard.CHOSEN);
    back.setTypeface(null, Typeface.BOLD);
    back.setContentDescription(back.getText());
    back.setGravity(Gravity.CENTER);
    back.setPadding(px(16), 0, px(16), 0);
    back.setOnClickListener(view -> bringBack());
    for (TextView text : new TextView[] { words, back }) text.setTextSize(15);
    bar.addView(words, new LinearLayout.LayoutParams(0, -2, 1));
    bar.addView(back, new LinearLayout.LayoutParams(-2, -1));
    LayoutParams spot = window(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCH_MODAL);
    Rect whole = bounds();
    spot.width = Math.min(px(340), whole.width() - px(32));
    spot.height = px(52);
    spot.x = (whole.width() - spot.width) / 2;
    spot.y = whole.height() - barBelow() - px(24) - spot.height;
    manager.addView(undo = bar, spot);
    clock.postDelayed(clearUndo, 7000);
  }

  private final Runnable clearUndo = new Runnable() {
    @Override public void run() {
      clock.removeCallbacks(this);
      if (undo != null) manager.removeView(undo);
      undo = null;
    }
  };

  // ---- the music app in use, as in Music.java
  private final AudioManager.AudioPlaybackCallback sounds = new AudioManager.AudioPlaybackCallback() {
    @Override public void onPlaybackConfigChanged(List<AudioPlaybackConfiguration> players) {
      clock.removeCallbacks(heardMusic);
      clock.postDelayed(heardMusic, 300); // Android's own answer runs a moment behind
    }
  };
  private final Runnable heardMusic = () -> { notice(false); if (card != null) card.refresh(); };

  boolean playing() { return audio != null && audio.isMusicActive(); }

  void music(String button) {
    sendBroadcast(new Intent(this, Rests.class).setAction(Rests.FORGET));
    Music.press(audio, button);
  }

  /** A second tap within a few seconds does nothing, as on the site. */
  void react(String kind) { link.react(kind); }

  void openNearo() { openNearo(false); }

  /** write: where they can write a status of their own. */
  void openNearo(boolean write) {
    closeCard();
    opened = SystemClock.elapsedRealtime();
    startActivity(nearo().putExtra(Floating.WRITE, write));
  }

  private void comeForward() { startActivity(nearo()); }
  private Intent nearo() { return new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); }

  // ---- a focus. The page may be asleep, so the phone is told from here when to ring.
  void startFocus(FloatActs acts) {
    link.begin(acts.minutes, acts.rest, acts.onHour, acts.meanwhile);
    TimerEnd.schedule(this, link.me.end);
  }

  void stopFocus() {
    link.stop();
    TimerEnd.cancel(this);
  }

  void undoStop() {
    link.undo();
    if (link.me.end > System.currentTimeMillis()) TimerEnd.schedule(this, link.me.end);
  }

  // ---- what is shown
  private class People implements FloatLink.Owner {
    @Override public void changed() { if (!asleep) { minute.run(); notice(false); } }
    @Override public void signedOut() { end(); }

    @Override public void reacted(boolean mine, String kind) {
      if (asleep || covered || !REACTIONS.containsKey(kind)) return;
      int seat = seatOf(mine);
      if (live != null && !tabbed()) live.say("react " + seat + " " + kind);
      showBubble(mine, REACTIONS.get(kind));
    }
  }

  /** The same hours as the site. */
  private static String time() {
    int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
    return hour >= 7 && hour < 17 ? "day" : hour >= 17 && hour < 19 ? "evening" : "night";
  }

  private void showScene() {
    if (asleep || covered) return;
    weather();
    renew();
    if (tabbed()) { bubbles(); return; } // nobody sees the room
    if (files.hash() == null) return; // the icon stays until the site has answered
    String scene = link.scene(time(), look.equals("cabin") && sky, mateAt);
    if (saver) { bubbles(); showPicture(scene); return; }
    if (live == null) openLive(scene);
    else if (!scene.equals(shown)) live.say("scene " + scene);
    shown = scene;
    mateShown = mateAt;
    bubbles();
  }

  /** The picture on the screen stays until the next one is drawn. */
  private void showPicture(String scene) {
    String key = files.key(look, scene);
    File file = files.picture(key);
    if (file.exists()) {
      if (sheet.show(file, key)) {
        file.setLastModified(System.currentTimeMillis());
        roomWidth = sheet.roomWidth();
        roomHeight = sheet.roomHeight();
        apply();
        standsOn(sheet.foot());
        mateShown = mateAt;
        bubbles();
        return;
      }
      file.delete();
    }
    if (painter != null || (key.equals(cannot) && SystemClock.elapsedRealtime() < again)) return; // when that one is done this is asked again
    painting = key;
    painter = new FloatPage(windows, files, this::heard);
    room.addView(painter, 0, new FrameLayout.LayoutParams(1, 1));
    painter.draw(look, scene, key);
    clock.postDelayed(tooSlow, 60_000);
  }

  private final Runnable tooSlow = () -> heard(painter, "failed too slow");

  private void openLive(String scene) {
    closePainter();
    liveDrawn = false;
    live = new FloatPage(windows, files, this::heard);
    room.addView(live, 0, new FrameLayout.LayoutParams(-1, -1));
    live.live(look, scene, Math.PI / 4 + angle * STEP);
  }

  /** What the room's page says; see desktop/page/desk.js. */
  private void heard(FloatPage page, String message) {
    if (page == null || (page != live && page != painter)) return; // already closed
    String[] words = message.split(" ", 3);
    if (!words[0].equals("mask") && !words[0].equals("heads")) Log.i("NearoFloat", message.length() > 90 ? message.substring(0, 90) : message);
    if (page == painter) {
      boolean stored = words[0].equals("picture") && words.length == 3 && files.store(words[1], words[2]);
      if (!stored && !words[0].equals("failed") && !words[0].equals("picture")) return;
      if (stored) cannot = null;
      else {
        failures = painting.equals(cannot) ? failures + 1 : 1;
        cannot = painting;
        again = SystemClock.elapsedRealtime() + 20_000L * Math.min(failures * failures, 30); // rarer each time, for the battery
        clock.postDelayed(minute, 20_500);
      }
      closePainter();
      showScene();
      return;
    }
    switch (words[0]) {
      case "size" -> { roomWidth = Integer.parseInt(words[1]); roomHeight = Integer.parseInt(words[2]); apply(); }
      case "mask" -> { // columns, rows, and where something is drawn
        String[] at = message.split(" ");
        int columns = Integer.parseInt(at[1]), last = at[3].lastIndexOf('1');
        if (last >= 0) standsOn((last / columns + 1f) / Integer.parseInt(at[2]));
      }
      case "heads" -> {
        String[] at = message.split(" ");
        heads = new int[4];
        for (int i = 0; i < 4; i++) heads[i] = Integer.parseInt(at[i + 1]);
        bubbles();
      }
      case "ready" -> live.say("scene " + shown); // it hears nothing before this, and more may have happened since it opened
      case "drawn" -> { liveDrawn = true; sheet.clear(); sheet.setVisibility(View.GONE); files.rest(); }
      case "failed", "failed:" -> { // no memory or no graphics: the pictures may still work
        if (liveDrawn && words[0].equals("failed")) return; // something small, in a room that works
        setSaver(true);
        if (card != null) card.refresh();
      }
      default -> { }
    }
  }

  private void closeLive() {
    if (live == null) return;
    FloatPage old = live;
    live = null;
    heads = null;
    shown = "";
    sheet.setVisibility(View.VISIBLE);
    room.removeView(old);
    old.destroy();
  }

  private void closePainter() {
    clock.removeCallbacks(tooSlow);
    if (painter == null) return;
    FloatPage old = painter;
    painter = null;
    room.removeView(old);
    old.destroy();
    files.rest();
  }

  /** The site may have a newer room, with new people or furniture. */
  private void renew() {
    long now = SystemClock.elapsedRealtime();
    if (renewing || (renewed > 0 && now - renewed < (files.hash() == null ? 50_000 : ROOM_AGE))) return;
    renewing = true;
    renewed = now;
    new Thread(() -> {
      boolean another = files.renew(getString(R.string.site));
      clock.post(() -> {
        renewing = false;
        if (room == null || !another) return;
        cannot = null;
        closeLive();
        closePainter();
        showScene();
      });
    }).start();
  }

  private int[] head(int seat) { return live != null && heads != null ? new int[] { heads[seat * 2], heads[seat * 2 + 1] } : sheet.head(seat); }

  private int seatOf(boolean mine) { int mate = link.matePlace(mateShown); return mine ? 1 - mate : mate; }

  /** What the two do, over their heads; nothing for someone who is just here, as on the page. */
  private void bubbles() {
    String[] icons = new String[2];
    int[][] at = new int[2][];
    for (int seat = 0; seat < 2; seat++) {
      FloatLink.Person who = link.in(seat, mateShown);
      boolean said = who == null && link.mateSaid();
      if (said) who = link.mate;
      if (bubble != null && seat == seatOf(bubbleMine)) icons[seat] = bubble;
      else if (who != null && !FloatCard.justHere(who)) icons[seat] = (said ? FloatBubbles.THOUGHT : "") + FloatCard.emoji(who);
      at[seat] = head(seat);
    }
    bubbles.show(icons, at, roomWidth);
    if (tab != null) {
      String does = link.mateHere || link.mateSaid() ? FloatCard.emoji(link.mate) : "🐾"; // the animal keeps the place
      tab.show(bubble != null && !bubbleMine ? bubble : does, side > 0, !link.mateHere);
    }
    String now = icons[0] + " " + icons[1];
    if (now.equals(overHeads)) return;
    overHeads = now;
    Log.i("NearoFloat", "over their heads: " + now);
  }

  /** A wave or a heart over someone's head, for a moment, in place of what they do. */
  private void showBubble(boolean mine, String emoji) {
    clock.removeCallbacks(hideBubble);
    bubble = emoji;
    bubbleMine = mine;
    bubbles();
    clock.postDelayed(hideBubble, 5000);
    Log.i("NearoFloat", "bubble " + seatOf(mine) + " " + emoji);
  }

  private final Runnable hideBubble = new Runnable() {
    @Override public void run() {
      clock.removeCallbacks(this);
      if (bubble == null) return;
      bubble = null;
      bubbles();
    }
  };

  /** Asleep or awake, as the phone and Nearo are. */
  private void settle() {
    boolean now = inside || away || !getSystemService(PowerManager.class).isInteractive() || getSystemService(KeyguardManager.class).isKeyguardLocked();
    if (asleep == now) return;
    asleep = now;
    Log.i("NearoFloat", now ? "asleep" : "awake");
    if (now) {
      closeCard();
      hideBubble.run();
      closePainter();
      clock.removeCallbacks(minute);
      link.close(1000);
    }
    if (!now && !always && Home.mayAsk(this)) covered = !home.shows();
    show(!now && !covered);
    looking.run();
    if (now) return;
    cannot = null;
    link.open(Floating.token(this));
    minute.run();
  }

  // ---- where it is
  private boolean held, buttonsShown = true; // held: a finger has them, or they are dropping
  private float foot = 1; // how far down its picture something is drawn
  private ValueAnimator drop;
  private int lift = -1; // how high the room stands while the card would cover it

  private Rect bounds() { return manager.getMaximumWindowMetrics().getBounds(); }
  private int px(float dp) { return Math.round(dp * getResources().getDisplayMetrics().density); }

  private boolean tabbed() { return tuck == TAB && !held; }

  /** Between the phone's own buttons, which may be at a side of a turned phone. */
  private int edge(int side) {
    android.graphics.Insets bar = buttonsShown ? manager.getMaximumWindowMetrics().getWindowInsets().getInsetsIgnoringVisibility(WindowInsets.Type.navigationBars()) : android.graphics.Insets.NONE;
    return side > 0 ? bounds().width() - bar.right : bar.left;
  }

  /** Where they stand when they are pushed in: half in sight, or just out of it. */
  private int tucked() {
    int part = tuck == HALF ? place.width / 2 : 0;
    return side > 0 ? edge(1) - part : edge(-1) + part - place.width;
  }

  private LayoutParams tabPlace() {
    LayoutParams spot = window(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCH_MODAL);
    spot.width = px(FloatTab.WIDTH);
    spot.height = px(FloatTab.HEIGHT);
    spot.x = side > 0 ? edge(1) - spot.width : edge(-1);
    spot.y = Math.max(0, Math.min(bounds().height() - barBelow() - spot.height, y + (place.height - spot.height) / 2));
    return spot;
  }

  /** The place nearest to the middle of the screen: there the other one stays in sight. */
  private int inSight() {
    int[] first = head(0), second = head(1);
    int left = first != null && second != null && first[0] > second[0] ? 1 : 0;
    return side > 0 ? left : 1 - left;
  }

  private void fit() {
    place.width = px(size) * roomWidth / NORMAL;
    place.height = place.width * roomHeight / roomWidth;
    if (!held && sits) y = ground();
    if (!held && tuck != 0) x = tucked();
    place.x = x;
    place.y = lift < 0 ? y : lift;
    float most = getSystemService(InputManager.class).getMaximumObscuringOpacityForTouch();
    place.alpha = through ? Math.min(opacity / 100f, most) : opacity / 100f; // Android blocks taps through anything more solid
    place.flags = through ? place.flags | LayoutParams.FLAG_NOT_TOUCHABLE : place.flags & ~LayoutParams.FLAG_NOT_TOUCHABLE;
  }

  private void apply() {
    fit();
    manager.updateViewLayout(room, place);
    if (tab != null && !held) manager.updateViewLayout(tab, tabPlace());
  }

  /** How far down they are when they sit: on the bottom edge, or on the phone's own buttons. */
  private int ground() { return bounds().height() - (buttonsShown ? barBelow() : 0) - Math.round(place.height * foot); }

  /** The picture may leave some room empty below them. */
  private void standsOn(float next) {
    if (next <= 0 || Math.abs(next - foot) < .004f) return;
    foot = next;
    weather();
    apply();
  }

  private void keepOnScreen() {
    fit();
    if (tuck == 0) x = Math.max(-place.width / 8, Math.min(bounds().width() - place.width * 7 / 8, x));
    y = Math.max(0, Math.min(ground(), y));
    fit();
  }

  /**
   * Let go: they stay there, sit down when the bottom is near, or go into the edge they were pushed over.
   * allIn: the finger went as far as the screen does.
   */
  private void letDrop(boolean allIn) {
    side = x + place.width / 2 > (edge(-1) + edge(1)) / 2 ? 1 : -1;
    float seen = (side > 0 ? edge(1) - x : x + place.width - edge(-1)) / (float) place.width;
    tuck = allIn || seen < .35f ? TAB : seen < .8f ? HALF : 0;
    mateAt = tuck == HALF && link.canSwap() ? inSight() : -1;
    sits = y > ground() - px(56);
    int fromX = x, fromY = y;
    held = false;
    keepOnScreen();
    SharedPreferences.Editor kept = prefs.edit().putInt("tuck", tuck).putInt("side", side).putInt("mateAt", mateAt);
    if (tuck == 0) kept.putInt("x", x).putInt("y", y).putBoolean("sits", sits);
    else kept.putInt("tuckY", y).putBoolean("tuckSits", sits); // the other one stays, to come back to
    kept.apply();
    slideFrom(fromX, fromY);
  }

  /** Out of the edge, to where they were before. */
  private void comeOut() {
    int fromX = x, fromY = y;
    tuck = 0;
    mateAt = -1;
    x = prefs.getInt("x", x);
    y = prefs.getInt("y", y);
    sits = prefs.getBoolean("sits", true);
    prefs.edit().putInt("tuck", 0).apply();
    keepOnScreen();
    slideFrom(fromX, fromY);
  }

  /** To where x and y are now. */
  private void slideFrom(int fromX, int fromY) {
    int toX = x, toY = y;
    held = true;
    show(!asleep && !covered);
    showScene();
    if (Math.abs(fromX - toX) + Math.abs(fromY - toY) < px(2)) { landed(); return; }
    x = fromX;
    y = fromY;
    apply();
    drop = ValueAnimator.ofFloat(0, 1);
    drop.setDuration(240);
    drop.setInterpolator(new AccelerateInterpolator());
    drop.addUpdateListener(now -> {
      if (!held || room == null) return;
      float part = (float) now.getAnimatedValue();
      x = Math.round(fromX + (toX - fromX) * part);
      y = Math.round(fromY + (toY - fromY) * part);
      apply();
    });
    drop.addListener(new AnimatorListenerAdapter() {
      @Override public void onAnimationEnd(Animator all) { if (room != null) { x = toX; y = toY; landed(); } }
    });
    drop.start();
  }

  private void landed() {
    held = false;
    apply();
    show(!asleep && !covered);
    Log.i("NearoFloat", "stands " + (tuck == TAB ? "behind a tab" : tuck == HALF ? "half in the edge" : "free"));
  }

  private void stopDrop() { if (drop != null) drop.cancel(); drop = null; }

  /** The windows hear of a turned screen themselves: the service is told while they still have the old measures. */
  private final android.content.ComponentCallbacks turns = new android.content.ComponentCallbacks() {
    @Override public void onConfigurationChanged(Configuration next) {
      if (room == null) return;
      closeCard();
      if (!held) { // turned back, they stand where they were left
        y = prefs.getInt(tuck == 0 ? "y" : "tuckY", y);
        if (tuck == 0) x = prefs.getInt("x", x);
      }
      keepOnScreen();
      apply();
    }
    @Override public void onLowMemory() {}
  };

  // ---- fingers
  @SuppressLint("ViewConstructor")
  private class Room extends FrameLayout {
    private final int slop;
    private float downX, downY, startSpan;
    private int startX, startY, startSize;
    private boolean moved, pinching;

    Room(Context context) { super(context); slop = ViewConfiguration.get(context).getScaledTouchSlop(); }

    @Override public boolean onInterceptTouchEvent(MotionEvent event) { return true; }

    /** Pulled out of an edge, or it would be Android's Back. */
    @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
      super.onLayout(changed, left, top, right, bottom);
      setSystemGestureExclusionRects(List.of(new Rect(0, 0, getWidth(), getHeight())));
    }

    private float span(MotionEvent event) {
      return (float) Math.hypot(event.getRawX(0) - event.getRawX(1), event.getRawY(0) - event.getRawY(1));
    }

    @SuppressLint("ClickableViewAccessibility")
    @Override public boolean onTouchEvent(MotionEvent event) {
      switch (event.getActionMasked()) {
        case MotionEvent.ACTION_DOWN -> {
          stopDrop();
          downX = event.getRawX(); downY = event.getRawY();
          startX = x; startY = y;
          if (tab != null) startX = side > 0 ? edge(1) - px(24) : edge(-1) + px(24) - place.width; // under the finger
          moved = pinching = false;
        }
        case MotionEvent.ACTION_POINTER_DOWN -> {
          pinching = true;
          held = false;
          showBin(false);
          startSpan = Math.max(1, span(event));
          startSize = size;
        }
        case MotionEvent.ACTION_MOVE -> {
          if (pinching) {
            if (event.getPointerCount() < 2) return true;
            int before = place.width, high = place.height;
            size = (int) Math.max(SMALLEST, Math.min(LARGEST, startSize * span(event) / startSpan));
            fit();
            x += (before - place.width) / 2; // grows around its middle
            y += (high - place.height) / 2;
            apply();
            return true;
          }
          float dx = event.getRawX() - downX, dy = event.getRawY() - downY;
          if (!moved && Math.hypot(dx, dy) < slop) return true;
          if (!moved) {
            moved = held = true;
            closeCard();
            showBin(true);
            if (tab != null) show(!asleep && !covered);
          }
          follow(event);
          bin.setScaleX(overBin(event) ? 1.25f : 1);
          bin.setScaleY(overBin(event) ? 1.25f : 1);
        }
        case MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          boolean drop = moved && !pinching && event.getActionMasked() == MotionEvent.ACTION_UP && overBin(event);
          showBin(false);
          if (drop) { x = startX; y = startY; held = false; keepOnScreen(); putAway(); return true; }
          if (moved || pinching) {
            if (!pinching && event.getActionMasked() == MotionEvent.ACTION_UP) follow(event); // a quick flick ends past its last move
            if (!pinching) { letDrop(atEdge(event)); return true; }
            keepOnScreen();
            apply();
            prefs.edit().putInt("size", size).apply();
            if (tuck == 0) prefs.edit().putInt("x", x).putInt("y", y).putBoolean("sits", sits).apply();
          } else if (event.getActionMasked() == MotionEvent.ACTION_UP && (card != null || cardClosed < event.getDownTime())) {
            performClick(); // unless this same tap, outside the card, has just closed it
          }
        }
        default -> { }
      }
      return true;
    }

    /** Someone who holds them by the inner side runs out of screen before they are out of sight. */
    private boolean atEdge(MotionEvent event) {
      float at = event.getRawX(), way = at - downX;
      return way > slop && at > edge(1) - px(12) || way < -slop && at < edge(-1) + px(12);
    }

    private void follow(MotionEvent event) {
      x = startX + Math.round(event.getRawX() - downX);
      y = startY + Math.round(event.getRawY() - downY);
      apply();
    }

    @Override public boolean performClick() {
      super.performClick();
      if (tuck != 0) comeOut();
      else if (card == null) openCard(); else closeCard();
      return true;
    }
  }

  // ---- the ✕ to drop it on
  private static final int BIN = 64;

  /** At the top, far from where they sit, so that nobody puts them away by accident. */
  private int binAt() { return bounds().height() / 9; }

  private boolean overBin(MotionEvent event) {
    Rect whole = bounds();
    return Math.hypot(event.getRawX() - whole.width() / 2f, event.getRawY() - binAt()) < px(BIN);
  }

  private void showBin(boolean show) {
    if (!show) { if (bin != null) manager.removeView((View) bin.getParent()); bin = null; return; }
    TextView cross = new TextView(windows);
    cross.setText("✕");
    cross.setTextSize(26);
    cross.setTextColor(FloatCard.TEXT);
    cross.setGravity(Gravity.CENTER);
    GradientDrawable circle = new GradientDrawable();
    circle.setShape(GradientDrawable.OVAL);
    circle.setColor(0xe6302821);
    cross.setBackground(circle);
    bin = cross;
    FrameLayout around = new FrameLayout(windows); // room to grow in
    around.addView(cross, new FrameLayout.LayoutParams(px(BIN), px(BIN), Gravity.CENTER));
    LayoutParams spot = window(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCHABLE);
    Rect whole = bounds();
    spot.width = spot.height = px(BIN * 1.4f);
    spot.x = (whole.width() - spot.width) / 2;
    spot.y = binAt() - spot.height / 2;
    manager.addView(around, spot);
  }

  // ---- the card, at the bottom, where the thumb is
  private void openCard() {
    card = new FloatCard(Language.of(windows), this, this::closeCard);
    manager.addView(card, cardPlace());
    apply();
  }

  /** The card has got another height. */
  void moveCard() { if (card != null) { manager.updateViewLayout(card, cardPlace()); apply(); } }

  /** What the phone's own buttons take of the bottom of the screen. */
  private int barBelow() { return manager.getMaximumWindowMetrics().getWindowInsets().getInsetsIgnoringVisibility(WindowInsets.Type.navigationBars()).bottom; }

  private LayoutParams cardPlace() {
    // The keyboard only goes to a window that can have the focus. The app below keeps it otherwise.
    LayoutParams spot = window((card.writes() ? 0 : LayoutParams.FLAG_NOT_FOCUSABLE) | LayoutParams.FLAG_NOT_TOUCH_MODAL | LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH);
    spot.softInputMode = LayoutParams.SOFT_INPUT_ADJUST_NOTHING; // the card itself makes room
    Rect whole = bounds();
    card.standOn(barBelow());
    spot.width = Math.min(px(420), whole.width());
    card.measure(View.MeasureSpec.makeMeasureSpec(spot.width, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED);
    spot.height = Math.min(card.getMeasuredHeight(), whole.height() - px(24));
    spot.x = (whole.width() - spot.width) / 2;
    spot.y = whole.height() - spot.height;
    int free = spot.y - px(8) - place.height; // the room steps up when it would be behind the card
    lift = free >= px(24) && y > free ? free : -1;
    return spot;
  }

  private void closeCard() {
    if (card != null) { manager.removeView(card); cardClosed = SystemClock.uptimeMillis(); }
    card = null;
    if (lift >= 0) { lift = -1; apply(); }
  }

  // ---- the notification Android wants while this runs: what the other one does, and a few buttons
  private void notice(boolean anyway) {
    boolean on = room != null, here = on && !away, playing = playing();
    String who = !here ? words(away ? R.string.float_away : R.string.float_on) : FloatCard.describe(Language.of(this), link);
    boolean wave = here && link.mateHere && link.connected;
    String all = who + here + playing + wave + through;
    if (!anyway && all.equals(noticed)) return;
    noticed = all;
    NotificationManager notices = getSystemService(NotificationManager.class);
    notices.createNotificationChannel(new NotificationChannel("float", words(R.string.float_name), NotificationManager.IMPORTANCE_LOW));
    PendingIntent open = PendingIntent.getActivity(this, NOTICE, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    Notification.Builder notice = new Notification.Builder(this, "float")
      .setSmallIcon(R.drawable.notification)
      .setContentTitle(who)
      .setContentIntent(open)
      .setGroup("float") // or Android folds it up with the one of the music, buttons and all
      .setShowWhen(false)
      .setOngoing(true);
    if (through) button(notice, R.string.float_touch, TOUCH_AGAIN);
    else if (away) button(notice, R.string.float_bring, BACK);
    else if (here) {
      notice.setStyle(new Notification.DecoratedCustomViewStyle())
        .setCustomContentView(buttons(R.layout.float_notice, who, playing, wave))
        .setCustomBigContentView(buttons(R.layout.float_notice_big, who, playing, wave));
    }
    if (Build.VERSION.SDK_INT >= 34) startForeground(NOTICE, notice.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
    else startForeground(NOTICE, notice.build());
  }

  private String words(int name) { return Language.of(this).getString(name); }

  private PendingIntent wish(String action) {
    return PendingIntent.getService(this, NOTICE, new Intent(this, FloatService.class).setAction(action), PendingIntent.FLAG_IMMUTABLE);
  }

  /** One button, and a tap anywhere does the same. */
  private void button(Notification.Builder notice, int name, String action) {
    notice.setContentIntent(wish(action)).addAction(new Notification.Action.Builder(null, words(name), wish(action)).build());
  }

  private RemoteViews buttons(int layout, String who, boolean playing, boolean wave) {
    RemoteViews row = new RemoteViews(getPackageName(), layout);
    row.setTextViewText(R.id.who, who);
    row.setImageViewResource(R.id.play, playing ? R.drawable.float_pause : R.drawable.float_play);
    row.setContentDescription(R.id.play, words(playing ? R.string.float_pause : R.string.float_play));
    row.setOnClickPendingIntent(R.id.play, wish(playing ? "pause" : "play"));
    if (layout == R.layout.float_notice_big) {
      row.setOnClickPendingIntent(R.id.previous, wish("previous"));
      row.setOnClickPendingIntent(R.id.next, wish("next"));
    }
    row.setViewVisibility(R.id.wave, wave ? View.VISIBLE : View.GONE);
    row.setOnClickPendingIntent(R.id.wave, wish(WAVE));
    row.setOnClickPendingIntent(R.id.put, wish(AWAY));
    return row;
  }
}
