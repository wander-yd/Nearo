package app.nearo;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.AudioPlaybackConfiguration;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * Pauses the music for planned rests and resumes it after, also on a locked phone, where the page sleeps.
 * It resumes only what its own pause stopped, and only if nothing has started since.
 */
public class Rests extends BroadcastReceiver {
  private static final long HEARD = 1500; // how long a music app may take to pause

  /** [[from, to], ...] in milliseconds; takes the place of the plan before. */
  static void plan(Context context, String rests) {
    try {
      new JSONArray(rests);
    } catch (JSONException wrong) {
      Log.i("Nearo", "Not a plan: " + rests);
      return;
    }
    prefs(context).edit().putString("plan", rests).apply();
    step(context, () -> { });
  }

  /** The person pressed a button: the music is theirs again until the next rest. */
  static void forget(Context context) {
    prefs(context).edit().putBoolean("paused", false).apply();
  }

  /** The same, from the floating room's process. */
  static final String FORGET = "forget";

  @Override public void onReceive(Context context, Intent intent) {
    if (FORGET.equals(intent.getAction())) { forget(context); return; }
    PendingResult result = goAsync();
    step(context.getApplicationContext(), result::finish);
  }

  private static SharedPreferences prefs(Context context) {
    return context.getSharedPreferences("rests", Context.MODE_PRIVATE);
  }

  private static void step(Context context, Runnable done) {
    SharedPreferences prefs = prefs(context);
    AudioManager audio = context.getSystemService(AudioManager.class);
    long now = System.currentTimeMillis(), next = Long.MAX_VALUE;
    boolean rest = false;
    try {
      JSONArray plan = new JSONArray(prefs.getString("plan", "[]"));
      for (int i = 0; i < plan.length(); i++) {
        long from = plan.getJSONArray(i).getLong(0), to = plan.getJSONArray(i).getLong(1);
        if (from <= now && now < to) rest = true;
        if (from > now) next = Math.min(next, from);
        if (to > now) next = Math.min(next, to);
      }
    } catch (JSONException wrong) {
      Log.i("Nearo", "Not a plan: " + wrong);
    }
    wake(context, next);

    boolean resting = prefs.getBoolean("resting", false);
    if (rest == resting) { done.run(); return; }
    if (rest) {
      int before = playing(audio);
      Log.i("Nearo", "Rest, playing: " + before);
      prefs.edit().putBoolean("resting", true).putBoolean("paused", false).apply();
      if (before == 0) { done.run(); return; }
      Music.press(audio, "pause");
      // Nearo's own sounds go on; only what fell silent is resumed later.
      new Handler(Looper.getMainLooper()).postDelayed(() -> {
        int after = playing(audio);
        Log.i("Nearo", "Still playing: " + after);
        if (prefs.getBoolean("resting", false)) prefs.edit().putBoolean("paused", after < before).putInt("others", after).apply();
        done.run();
      }, HEARD);
    } else {
      boolean paused = prefs.getBoolean("paused", false);
      Log.i("Nearo", "Rest over, paused: " + paused + ", playing: " + playing(audio));
      if (paused && playing(audio) <= prefs.getInt("others", 0)) Music.press(audio, "play");
      prefs.edit().putBoolean("resting", false).putBoolean("paused", false).apply();
      done.run();
    }
  }

  /** How many players of music there are, not counting the sounds of notifications and the like. */
  private static int playing(AudioManager audio) {
    int players = 0;
    for (AudioPlaybackConfiguration player : audio.getActivePlaybackConfigurations()) {
      int usage = player.getAudioAttributes().getUsage();
      if (usage == AudioAttributes.USAGE_MEDIA || usage == AudioAttributes.USAGE_UNKNOWN) players++;
    }
    return players;
  }

  private static void wake(Context context, long time) {
    AlarmManager alarms = context.getSystemService(AlarmManager.class);
    PendingIntent alarm = PendingIntent.getBroadcast(context, 0, new Intent(context, Rests.class), PendingIntent.FLAG_IMMUTABLE);
    if (time == Long.MAX_VALUE) alarms.cancel(alarm);
    // An alarm clock is on time even when the phone is saving power.
    else if (alarms.canScheduleExactAlarms()) alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(time, null), alarm);
    else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, alarm);
  }
}
