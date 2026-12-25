package app.nearo;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import java.util.function.Consumer;

/**
 * Keeps Nearo's own music and sounds going behind other apps and with the screen off: without this Android puts the
 * page to sleep. The page says what plays (Music.java) and hears which button was pressed in the notification, on the
 * lock screen or on headphones. The page does the playing.
 */
public class Playing extends Service {
  private static final int NOTICE = 8; // TimerEnd has 1, FloatService 7
  private static final long PATIENCE = 10 * 60_000; // how long a pause keeps the buttons
  private static String state = "off"; // music, room (sounds without music), paused or off
  private static Playing running;
  static Consumer<String> page; // told "play", "pause", "next" or "previous"

  private final Handler clock = new Handler(Looper.getMainLooper());
  private MediaSession session;
  private AudioManager audio;
  private boolean called; // a phone call paused it
  private final Runnable enough = () -> { state = "off"; stopSelf(); };
  private final AudioManager.OnModeChangedListener calls = mode -> {
    boolean call = mode != AudioManager.MODE_NORMAL;
    if (call && isOn()) { called = true; press("pause"); }
    else if (!call && called) { called = false; press("play"); }
  };

  static boolean isOn() { return state.equals("music") || state.equals("room"); }

  static void tell(Context context, String next) {
    if (next.equals(state)) return;
    state = next;
    if (running != null) running.settle();
    else if (isOn()) try {
      context.startForegroundService(new Intent(context, Playing.class));
    } catch (IllegalStateException notNow) { // it began while Nearo was not on the screen
      Log.i("Nearo", "The music may stop: " + notNow);
    }
  }

  @Override public IBinder onBind(Intent intent) { return null; }

  @Override public void onCreate() {
    super.onCreate();
    audio = getSystemService(AudioManager.class);
    audio.addOnModeChangedListener(getMainExecutor(), calls);
  }

  @Override public int onStartCommand(Intent intent, int flags, int id) {
    running = this;
    settle();
    if (intent != null && intent.getAction() != null) press(intent.getAction());
    return START_NOT_STICKY;
  }

  private void settle() {
    show();
    clock.removeCallbacks(enough);
    if (state.equals("off")) stopSelf(); // the page plays nothing any more, or is gone
    else if (!isOn()) clock.postDelayed(enough, PATIENCE);
  }

  @Override public void onDestroy() {
    running = null;
    clock.removeCallbacks(enough);
    audio.removeOnModeChangedListener(calls);
    if (session != null) session.release();
    super.onDestroy();
  }

  private static void press(String button) {
    Log.i("Nearo", "Pressed: " + button);
    if (page != null) page.accept(button);
  }

  private void show() {
    boolean on = isOn();
    // Sounds alone get no buttons on headphones: those stay with the music app that may play along.
    if (session == null && state.equals("music")) begin();
    if (session != null) {
      if (state.equals("room")) { session.release(); session = null; }
      else session.setPlaybackState(new PlaybackState.Builder()
        .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
        .setState(on ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1).build());
    }
    getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("playing", words(R.string.float_music), NotificationManager.IMPORTANCE_LOW));
    Notification.Builder notice = new Notification.Builder(this, "playing")
      .setSmallIcon(R.drawable.float_note)
      .setContentTitle("Nearo")
      .setGroup("playing") // not folded up with the floating room's
      .setContentText(words(session == null ? R.string.playing_room : R.string.float_music))
      .setContentIntent(PendingIntent.getActivity(this, NOTICE, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setShowWhen(false)
      .setOngoing(on);
    if (session != null) button(notice, R.drawable.float_previous, R.string.float_previous, "previous");
    button(notice, on ? R.drawable.float_pause : R.drawable.float_play, on ? R.string.float_pause : R.string.float_play, on ? "pause" : "play");
    if (session != null) {
      button(notice, R.drawable.float_next, R.string.float_next, "next");
      notice.setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
    }
    startForeground(NOTICE, notice.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
  }

  private void begin() {
    session = new MediaSession(this, "Nearo");
    session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, "Nearo").putString(MediaMetadata.METADATA_KEY_ARTIST, words(R.string.float_music)).build());
    session.setCallback(new MediaSession.Callback() {
      @Override public void onPlay() { press("play"); }
      @Override public void onPause() { press("pause"); }
      @Override public void onStop() { press("pause"); }
      @Override public void onSkipToNext() { press("next"); }
      @Override public void onSkipToPrevious() { press("previous"); }
    });
    session.setActive(true);
  }

  private void button(Notification.Builder notice, int icon, int name, String action) {
    PendingIntent press = PendingIntent.getForegroundService(this, NOTICE, new Intent(this, Playing.class).setAction(action), PendingIntent.FLAG_IMMUTABLE);
    notice.addAction(new Notification.Action.Builder(Icon.createWithResource(this, icon), words(name), press).build());
  }

  private String words(int name) { return Language.of(this).getString(name); }
}
