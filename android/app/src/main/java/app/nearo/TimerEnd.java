package app.nearo;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Tells you the focus timer ended while Nearo is not on screen. */
public class TimerEnd extends BroadcastReceiver {
  private static final String CHANNEL = "timer";

  static void schedule(Context context, long end) {
    AlarmManager alarms = context.getSystemService(AlarmManager.class);
    if (alarms.canScheduleExactAlarms()) {
      // An alarm clock rings on time even when the phone is saving power.
      alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(end, openApp(context)), ring(context));
    } else {
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, ring(context));
    }
  }

  static void cancel(Context context) {
    context.getSystemService(AlarmManager.class).cancel(ring(context));
    context.getSystemService(NotificationManager.class).cancel(1);
  }

  private static PendingIntent ring(Context context) {
    return PendingIntent.getBroadcast(context, 0, new Intent(context, TimerEnd.class), PendingIntent.FLAG_IMMUTABLE);
  }

  private static PendingIntent openApp(Context context) {
    // The same intent as the home screen icon: brings Nearo back as it was.
    Intent open = new Intent(context, MainActivity.class)
        .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    return PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE);
  }

  @Override public void onReceive(Context context, Intent intent) {
    NotificationManager notifications = context.getSystemService(NotificationManager.class);
    notifications.createNotificationChannel(
        new NotificationChannel(CHANNEL, Language.of(context).getString(R.string.timer_channel), NotificationManager.IMPORTANCE_HIGH));
    notifications.notify(1, new Notification.Builder(context, CHANNEL)
        .setSmallIcon(R.drawable.notification)
        .setContentTitle(Language.of(context).getString(R.string.timer_title))
        .setContentText(Language.of(context).getString(R.string.timer_text))
        .setCategory(Notification.CATEGORY_ALARM)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .setContentIntent(openApp(context))
        .setAutoCancel(true)
        .build());
  }
}
