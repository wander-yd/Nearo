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
 * Pinch to size, tap for the card, drop them on the ✕ at the top to put them away.
 * It shows what Nearo says both people do (FloatLink.java). Everything stops, the connection too, while the
 * phone is locked, Nearo itself is open or it is put away; then the notification and the switch in the phone's
 * quick settings (FloatTile.java) bring it back. Switched on and off by Floating.java.
 */
public class FloatService extends Service {
  static final int SMALLEST = 80, LARGEST = 360; // dp for the whole room's width
  private static final int NORMAL = 232; // that width in room pixels; the two people alone are less wide
  private static final double STEP = Math.PI / 20;
  static final String SHOW = "show", HIDE = "hide", OFF = "off", AWAY = "away", BACK = "back", WORDS = "words"; // WORDS: in another language now
  private static final String TOUCH_AGAIN = "touch", WAVE = "wave";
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
  private int bubbleSeat = -1;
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
    size = prefs.getInt("size", 220);
    opacity = prefs.getInt("opacity", 100);
    angle = prefs.getInt("angle-" + look, look.equals("duo") ? 5 : 0);
    windows = createDisplayContext(getSystemService(android.hardware.display.DisplayManager.class).getDisplay(android.view.Display.DEFAULT_DISPLAY))
      .createWindowContext(LayoutParams.TYPE_APPLICATION_OVERLAY, null);
    manager = windows.getSystemService(WindowManager.class);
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
      audio.unregisterAudioPlaybackCallback(sounds);
      clearUndo.run();
      closeCard();
      stopDrop();
      showBin(false);
      closeLive();
      closePainter();
      link.close(1000);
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
    room.setVisibility(on ? View.VISIBLE : View.GONE);
    weather();
    if (live == null) return;
    if (on) { live.resumeTimers(); live.onResume(); } else { live.onPause(); live.pauseTimers(); }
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

    @Override public void reacted(int seat, String kind) {
      if (asleep || covered || !REACTIONS.containsKey(kind)) return;
      if (live != null) live.say("react " + seat + " " + kind);
      showBubble(seat, REACTIONS.get(kind));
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
    if (files.hash() == null) return; // the icon stays until the site has answered
    String scene = link.scene(time(), look.equals("cabin") && sky);
    if (saver) { bubbles(); showPicture(scene); return; }
    if (live == null) openLive(scene);
    else if (!scene.equals(shown)) live.say("scene " + scene);
    shown = scene;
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

  /** What the two do, over their heads; nothing for someone who is just here, as on the page. */
  private void bubbles() {
    String[] icons = new String[2];
    int[][] at = new int[2][];
    for (int seat = 0; seat < 2; seat++) {
      FloatLink.Person who = link.in(seat);
      boolean said = who == null && link.mateSaid();
      if (said) who = link.mate;
      if (seat == bubbleSeat) icons[seat] = bubble;
      else if (who != null && !FloatCard.justHere(who)) icons[seat] = (said ? FloatBubbles.THOUGHT : "") + FloatCard.emoji(who);
      at[seat] = head(seat);
    }
    bubbles.show(icons, at, roomWidth);
    String now = icons[0] + " " + icons[1];
    if (now.equals(overHeads)) return;
    overHeads = now;
    Log.i("NearoFloat", "over their heads: " + now);
  }

  /** A wave or a heart over someone's head, for a moment, in place of what they do. */
  private void showBubble(int seat, String emoji) {
    clock.removeCallbacks(hideBubble);
    bubble = emoji;
    bubbleSeat = seat;
    bubbles();
    clock.postDelayed(hideBubble, 5000);
    Log.i("NearoFloat", "bubble " + seat + " " + emoji);
  }

  private final Runnable hideBubble = new Runnable() {
    @Override public void run() {
      clock.removeCallbacks(this);
      if (bubble == null) return;
      bubble = null;
      bubbleSeat = -1;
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

  private void fit() {
    place.width = px(size) * roomWidth / NORMAL;
    place.height = place.width * roomHeight / roomWidth;
    if (!held && sits) y = ground();
    place.x = x;
    place.y = lift < 0 ? y : lift;
    float most = getSystemService(InputManager.class).getMaximumObscuringOpacityForTouch();
    place.alpha = through ? Math.min(opacity / 100f, most) : opacity / 100f; // Android blocks taps through anything more solid
    place.flags = through ? place.flags | LayoutParams.FLAG_NOT_TOUCHABLE : place.flags & ~LayoutParams.FLAG_NOT_TOUCHABLE;
  }

  private void apply() {
    fit();
    manager.updateViewLayout(room, place);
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
    x = Math.max(-place.width / 8, Math.min(bounds().width() - place.width * 7 / 8, x));
    y = Math.max(0, Math.min(ground(), y));
    fit();
  }

  /** Let go: they stay there, or sit down when the edge is near. */
  private void letDrop() {
    sits = y > ground() - px(56);
    keepOnScreen();
    if (!sits) { held = false; apply(); return; }
    drop = ValueAnimator.ofInt(y, ground());
    drop.setDuration(260);
    drop.setInterpolator(new AccelerateInterpolator());
    drop.addUpdateListener(now -> { if (held && room != null) { y = (int) now.getAnimatedValue(); apply(); } });
    drop.addListener(new AnimatorListenerAdapter() {
      @Override public void onAnimationEnd(Animator all) { held = false; if (room != null) apply(); }
    });
    drop.start();
  }

  private void stopDrop() { if (drop != null) drop.cancel(); drop = null; }

  @Override public void onConfigurationChanged(Configuration next) {
    super.onConfigurationChanged(next);
    if (room == null) return;
    closeCard();
    keepOnScreen();
    apply();
  }

  // ---- fingers
  @SuppressLint("ViewConstructor")
  private class Room extends FrameLayout {
    private final int slop;
    private float downX, downY, startSpan;
    private int startX, startY, startSize;
    private boolean moved, pinching;

    Room(Context context) { super(context); slop = ViewConfiguration.get(context).getScaledTouchSlop(); }

    @Override public boolean onInterceptTouchEvent(MotionEvent event) { return true; }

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
          if (!moved) { moved = held = true; closeCard(); showBin(true); }
          follow(event);
          bin.setScaleX(overBin(event) ? 1.25f : 1);
          bin.setScaleY(overBin(event) ? 1.25f : 1);
        }
        case MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          boolean drop = moved && !pinching && event.getActionMasked() == MotionEvent.ACTION_UP && overBin(event);
          showBin(false);
          if (drop) { x = startX; y = startY; held = false; putAway(); return true; }
          if (moved || pinching) {
            if (!pinching && event.getActionMasked() == MotionEvent.ACTION_UP) follow(event); // a quick flick ends past its last move
            if (pinching) { keepOnScreen(); apply(); } else letDrop();
            prefs.edit().putInt("x", x).putInt("y", y).putBoolean("sits", sits).putInt("size", size).apply();
          } else if (event.getActionMasked() == MotionEvent.ACTION_UP && (card != null || cardClosed < event.getDownTime())) {
            performClick(); // unless this same tap, outside the card, has just closed it
          }
        }
        default -> { }
      }
      return true;
    }

    private void follow(MotionEvent event) {
      x = startX + Math.round(event.getRawX() - downX);
      y = startY + Math.round(event.getRawY() - downY);
      apply();
    }

    @Override public boolean performClick() {
      super.performClick();
      if (card == null) openCard(); else closeCard();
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
    LayoutParams spot = window(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCH_MODAL | LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH);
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
