package app.nearo.floating;

import android.annotation.SuppressLint;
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
import android.graphics.drawable.GradientDrawable;
import android.hardware.input.InputManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.view.WindowManager.LayoutParams;
import android.widget.FrameLayout;
import android.widget.TextView;

/**
 * The room over other apps: drag to move, pinch to size, tap for the card, drop on the ✕ to close.
 * Everything stops while the screen is off.
 */
public class FloatService extends Service {
  static final int SMALLEST = 80, LARGEST = 360; // dp for the whole room's width
  private static final int NORMAL = 232; // that width in room pixels; the two people alone are less wide
  private static final double STEP = Math.PI / 20;
  private static final String TOUCH_AGAIN = "touch";

  String look, status;
  boolean saver;
  int size, opacity;
  private boolean through;
  private int angle, x, y, roomWidth = NORMAL, roomHeight = 226;

  private SharedPreferences prefs;
  private Context windows; // what windows and their views are made with
  private WindowManager manager;
  private LayoutParams place;
  private FrameLayout room;
  private SheetView sheet;
  private LiveView live;
  private Card card;
  private long cardClosed;
  private View bin;
  private String time = "";
  private boolean asleep;
  private final Handler clock = new Handler(Looper.getMainLooper());
  private final Runnable minute = new Runnable() {
    @Override public void run() {
      if (!Scenes.time().equals(time)) showStatus();
      clock.postDelayed(this, 60_000);
    }
  };
  private final BroadcastReceiver screen = new BroadcastReceiver() {
    @Override public void onReceive(Context context, Intent intent) { sleep(Intent.ACTION_SCREEN_OFF.equals(intent.getAction())); }
  };

  @Override public IBinder onBind(Intent intent) { return null; }

  @Override public int onStartCommand(Intent intent, int flags, int id) {
    notice();
    if (!Settings.canDrawOverlays(this)) { stopSelf(); return START_NOT_STICKY; }
    if (room == null) begin();
    else if (intent != null && TOUCH_AGAIN.equals(intent.getAction())) { through = false; apply(); notice(); }
    return START_STICKY;
  }

  private void begin() {
    prefs = getSharedPreferences("float", MODE_PRIVATE);
    look = prefs.getString("look", "floor");
    status = prefs.getString("status", "focus");
    saver = prefs.getBoolean("saver", true);
    size = prefs.getInt("size", 170);
    opacity = prefs.getInt("opacity", 100);
    angle = prefs.getInt("angle-" + look, look.equals("duo") ? 5 : 0);
    windows = createDisplayContext(getSystemService(android.hardware.display.DisplayManager.class).getDisplay(android.view.Display.DEFAULT_DISPLAY))
      .createWindowContext(LayoutParams.TYPE_APPLICATION_OVERLAY, null);
    manager = windows.getSystemService(WindowManager.class);
    room = new Room(windows);
    room.setContentDescription("Nearo");
    sheet = new SheetView(windows);
    room.addView(sheet, new FrameLayout.LayoutParams(-1, -1));
    place = window(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCH_MODAL);
    Rect whole = bounds();
    x = prefs.getInt("x", whole.width() - px(size) - px(8));
    y = prefs.getInt("y", whole.height() - px(size) - px(120));
    showSheet();
    if (!saver) openLive();
    keepOnScreen();
    fit();
    manager.addView(room, place);
    IntentFilter changes = new IntentFilter(Intent.ACTION_SCREEN_OFF);
    changes.addAction(Intent.ACTION_SCREEN_ON);
    registerReceiver(screen, changes);
    clock.postDelayed(minute, 60_000);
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
      closeCard();
      showBin(false);
      closeLive();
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
    closeLive();
    showSheet();
    if (!saver) openLive();
    apply();
  }

  void setSaver(boolean next) {
    if (saver == next) return;
    saver = next;
    prefs.edit().putBoolean("saver", saver).apply();
    if (saver) { closeLive(); showSheet(); apply(); } else openLive();
  }

  void setStatus(String next) {
    status = next;
    prefs.edit().putString("status", status).apply();
    showStatus();
  }

  void setSize(int next) { size = Math.max(SMALLEST, Math.min(LARGEST, next)); prefs.edit().putInt("size", size).apply(); apply(); }

  void setOpacity(int next) { opacity = next; prefs.edit().putInt("opacity", opacity).apply(); apply(); }

  void turn(int steps) {
    angle += steps;
    prefs.edit().putInt("angle-" + look, angle).apply();
    if (live != null) live.say("turn " + steps * STEP);
    if (sheet.getVisibility() == View.VISIBLE) showSheet();
  }

  /** Taps go to what is behind, until the notification's button brings them back. */
  void tapThrough() { through = true; closeCard(); apply(); notice(); }

  // ---- what is shown
  private void showSheet() {
    time = Scenes.time();
    sheet.setVisibility(View.VISIBLE);
    sheet.show(look + "-" + time + "-" + status, angle);
    if (sheet.roomWidth() > 0) { roomWidth = sheet.roomWidth(); roomHeight = sheet.roomHeight(); }
  }

  private void showStatus() {
    if (live != null) live.say("scene " + Scenes.scene(status, time = Scenes.time()));
    if (sheet.getVisibility() == View.VISIBLE) { showSheet(); apply(); }
  }

  /** The stored picture stays until the live room is drawn. */
  private void openLive() {
    live = new LiveView(windows, message -> {
      Log.i("NearoFloat", message.length() > 60 ? message.substring(0, 60) : message);
      if (live == null) return;
      String[] words = message.split(" ");
      if (words[0].equals("size")) { roomWidth = Integer.parseInt(words[1]); roomHeight = Integer.parseInt(words[2]); apply(); }
      if (words[0].equals("drawn")) { sheet.clear(); sheet.setVisibility(View.GONE); }
      if (words[0].equals("gone") || words[0].equals("no3d")) { // no memory or no graphics: the stored pictures still work
        setSaver(true);
        if (card != null) card.refresh();
      }
    });
    room.addView(live, 0, new FrameLayout.LayoutParams(-1, -1));
    live.open(look, Scenes.scene(status, Scenes.time()), Math.PI / 4 + angle * STEP);
  }

  private void closeLive() {
    if (live == null) return;
    LiveView old = live;
    live = null;
    room.removeView(old);
    old.destroy();
  }

  private void sleep(boolean now) {
    if (asleep == now) return;
    asleep = now;
    if (now) closeCard();
    room.setVisibility(now ? View.GONE : View.VISIBLE);
    if (live != null) { if (now) live.onPause(); else live.onResume(); }
    clock.removeCallbacks(minute);
    if (!now) minute.run();
    Log.i("NearoFloat", now ? "asleep" : "awake");
  }

  // ---- where it is
  private Rect bounds() { return manager.getMaximumWindowMetrics().getBounds(); }
  private int px(float dp) { return Math.round(dp * getResources().getDisplayMetrics().density); }

  private void fit() {
    place.width = px(size) * roomWidth / NORMAL;
    place.height = place.width * roomHeight / roomWidth;
    place.x = x;
    place.y = y;
    float most = getSystemService(InputManager.class).getMaximumObscuringOpacityForTouch();
    place.alpha = through ? Math.min(opacity / 100f, most) : opacity / 100f; // Android blocks taps through anything more solid
    place.flags = through ? place.flags | LayoutParams.FLAG_NOT_TOUCHABLE : place.flags & ~LayoutParams.FLAG_NOT_TOUCHABLE;
  }

  private void apply() {
    fit();
    manager.updateViewLayout(room, place);
  }

  /** At least half of it stays on the screen. */
  private void keepOnScreen() {
    fit();
    Rect whole = bounds();
    x = Math.max(-place.width / 2, Math.min(whole.width() - place.width / 2, x));
    y = Math.max(0, Math.min(whole.height() - place.height / 2, y));
  }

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
          downX = event.getRawX(); downY = event.getRawY();
          startX = x; startY = y;
          moved = pinching = false;
        }
        case MotionEvent.ACTION_POINTER_DOWN -> {
          pinching = true;
          showBin(false);
          startSpan = Math.max(1, span(event));
          startSize = size; startX = x; startY = y;
        }
        case MotionEvent.ACTION_MOVE -> {
          if (pinching) {
            if (event.getPointerCount() < 2) return true;
            int before = place.width, tall = place.height;
            size = (int) Math.max(SMALLEST, Math.min(LARGEST, startSize * span(event) / startSpan));
            fit();
            x += (before - place.width) / 2; // grows around its middle
            y += (tall - place.height) / 2;
            apply();
            return true;
          }
          float dx = event.getRawX() - downX, dy = event.getRawY() - downY;
          if (!moved && Math.hypot(dx, dy) < slop) return true;
          if (!moved) { moved = true; closeCard(); showBin(true); }
          follow(event);
          bin.setScaleX(overBin(event) ? 1.25f : 1);
          bin.setScaleY(overBin(event) ? 1.25f : 1);
        }
        case MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          boolean drop = moved && !pinching && event.getActionMasked() == MotionEvent.ACTION_UP && overBin(event);
          showBin(false);
          if (drop) { stopSelf(); return true; }
          if (moved || pinching) {
            if (!pinching && event.getActionMasked() == MotionEvent.ACTION_UP) follow(event); // a quick flick ends past its last move
            keepOnScreen();
            apply();
            prefs.edit().putInt("x", x).putInt("y", y).putInt("size", size).apply();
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
  private static final int BIN = 64, BIN_UP = 110;

  private boolean overBin(MotionEvent event) {
    Rect whole = bounds();
    return Math.hypot(event.getRawX() - whole.width() / 2f, event.getRawY() - (whole.height() - px(BIN_UP))) < px(BIN);
  }

  private void showBin(boolean show) {
    if (!show) { if (bin != null) manager.removeView((View) bin.getParent()); bin = null; return; }
    TextView cross = new TextView(windows);
    cross.setText("✕");
    cross.setTextSize(26);
    cross.setTextColor(0xfff5e9d8);
    cross.setGravity(Gravity.CENTER);
    GradientDrawable circle = new GradientDrawable();
    circle.setShape(GradientDrawable.OVAL);
    circle.setColor(0xe62f2823);
    cross.setBackground(circle);
    bin = cross;
    FrameLayout around = new FrameLayout(windows); // room to grow in
    around.addView(cross, new FrameLayout.LayoutParams(px(BIN), px(BIN), Gravity.CENTER));
    LayoutParams spot = window(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCHABLE);
    Rect whole = bounds();
    spot.width = spot.height = px(BIN * 1.4f);
    spot.x = (whole.width() - spot.width) / 2;
    spot.y = whole.height() - px(BIN_UP) - spot.height / 2;
    manager.addView(around, spot);
  }

  // ---- the card
  private void openCard() {
    card = new Card(windows, this, this::closeCard);
    LayoutParams spot = window(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCH_MODAL | LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH);
    Rect whole = bounds();
    spot.width = Math.min(px(300), whole.width() - px(16));
    card.measure(View.MeasureSpec.makeMeasureSpec(spot.width, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED);
    spot.height = card.getMeasuredHeight();
    spot.x = Math.max(px(8), Math.min(whole.width() - spot.width - px(8), x + place.width / 2 - spot.width / 2));
    int above = y - spot.height - px(8), below = y + place.height + px(8);
    spot.y = above >= px(32) ? above : below + spot.height <= whole.height() - px(48) ? below : px(40);
    manager.addView(card, spot);
  }

  private void closeCard() {
    if (card != null) { manager.removeView(card); cardClosed = SystemClock.uptimeMillis(); }
    card = null;
  }

  // ---- the notification Android wants while this runs
  private void notice() {
    NotificationManager notices = getSystemService(NotificationManager.class);
    NotificationChannel quiet = new NotificationChannel("float", "Nearo Float", NotificationManager.IMPORTANCE_LOW);
    notices.createNotificationChannel(quiet);
    PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    Notification.Builder notice = new Notification.Builder(this, "float")
      .setSmallIcon(R.drawable.notification)
      .setContentTitle(getString(R.string.float_on))
      .setContentIntent(open)
      .setOngoing(true);
    if (through) {
      PendingIntent touch = PendingIntent.getService(this, 1, new Intent(this, FloatService.class).setAction(TOUCH_AGAIN), PendingIntent.FLAG_IMMUTABLE);
      notice.setContentIntent(touch).addAction(new Notification.Action.Builder(null, getString(R.string.float_touch), touch).build());
    }
    if (Build.VERSION.SDK_INT >= 34) startForeground(1, notice.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
    else startForeground(1, notice.build());
  }
}
