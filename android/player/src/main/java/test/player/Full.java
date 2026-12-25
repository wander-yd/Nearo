package test.player;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;

/** Fills the whole screen as a game does. */
public class Full extends Activity {
  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    View field = new View(this);
    field.setBackgroundColor(Color.rgb(127, 184, 122));
    setContentView(field);
    getWindow().setDecorFitsSystemWindows(false);
    WindowInsetsController bars = getWindow().getInsetsController();
    bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    bars.hide(WindowInsets.Type.systemBars());
  }
}
