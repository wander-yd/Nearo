package app.nearo;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Process;
import android.provider.Settings;

import java.util.Objects;

/**
 * Whether the phone shows its home screen, for a floating room that stays only there. Android tells that only to apps
 * that may see which apps are used (a switch in its settings, asked for when someone chooses this). Nothing of it is kept or sent.
 */
class Home {
  private final Context context;
  private final UsageStatsManager usage;
  private String app = "", screen = ""; // what is in front; empty when it left and nothing else has said so yet
  private long asked;

  Home(Context context) { this.context = context; usage = context.getSystemService(UsageStatsManager.class); }

  static boolean mayAsk(Context context) {
    int mode = context.getSystemService(AppOpsManager.class).unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName());
    return mode == AppOpsManager.MODE_ALLOWED;
  }

  /** Android's switch for it. */
  static Intent settings(Context context) {
    Intent own = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:" + context.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    return own.resolveActivity(context.getPackageManager()) != null ? own : new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
  }

  /**
   * What came to the front last and has not left since. The first time it looks back a few hours; later a little further
   * than the last time, because Android may be late with its news.
   */
  boolean shows() {
    long now = System.currentTimeMillis();
    UsageEvents events = usage.queryEvents(asked == 0 ? now - 6 * 3600_000 : asked - 10_000, now + 1000);
    asked = now;
    UsageEvents.Event event = new UsageEvents.Event();
    while (events != null && events.getNextEvent(event)) {
      int type = event.getEventType();
      if (type == UsageEvents.Event.ACTIVITY_RESUMED) { app = event.getPackageName(); screen = event.getClassName(); }
      else if ((type == UsageEvents.Event.ACTIVITY_PAUSED || type == UsageEvents.Event.ACTIVITY_STOPPED) && app.equals(event.getPackageName()) && Objects.equals(screen, event.getClassName())) app = "";
    }
    ResolveInfo home = context.getPackageManager().resolveActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY);
    return home != null && app.equals(home.activityInfo.packageName);
  }
}
