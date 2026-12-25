package app.nearo;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** The floating room's switch in the phone's quick settings: puts it away and brings it back. */
public class FloatTile extends TileService {
  static void refresh(Context context) { requestListeningState(context, new ComponentName(context, FloatTile.class)); }

  @Override public void onStartListening() { show(Floating.isOn(this) && !Floating.isAway(this)); }

  private void show(boolean on) {
    Tile tile = getQsTile();
    if (tile == null) return;
    tile.setState(on ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
    tile.updateTile();
  }

  @SuppressLint("StartActivityAndCollapseDeprecated")
  @Override public void onClick() {
    if (!Floating.isOn(this)) { // never switched on: that takes Nearo's settings
      Intent nearo = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 0, nearo, PendingIntent.FLAG_IMMUTABLE));
      else startActivityAndCollapse(nearo);
      return;
    }
    boolean back = Floating.isAway(this);
    Floating.send(this, back ? FloatService.BACK : FloatService.AWAY);
    show(back);
  }
}
