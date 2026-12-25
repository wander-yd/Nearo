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

/**
 * Whether the phone shows its home screen, for a floating room that stays only there. Android tells that only to apps
 * that may see which apps are used (a switch in its settings, asked for when someone chooses this). Nothing of it is kept or sent.
 */
class Home {
  private final Context context;
  private final UsageStatsManager usage;
  private String last = "";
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

  /** What came to the front last. The first time it looks back a few hours. */
  boolean shows() {
    long now = System.currentTimeMillis();
    UsageEvents events = usage.queryEvents(asked == 0 ? now - 6 * 3600_000 : asked - 3000, now + 1000);
    asked = now;
    UsageEvents.Event event = new UsageEvents.Event();
    while (events != null && events.getNextEvent(event)) if (event.getEventType() == UsageEvents.Event.ACTIVITY_RESUMED) last = event.getPackageName();
    ResolveInfo home = context.getPackageManager().resolveActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY);
    return home != null && last.equals(home.activityInfo.packageName);
  }
}
