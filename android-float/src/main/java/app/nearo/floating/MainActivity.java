package app.nearo.floating;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;

/** The two settings Android asks for, and the button that starts the floating room. */
public class MainActivity extends Activity {
  private Button allow;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    int pad = (int) (32 * getResources().getDisplayMetrics().density);
    LinearLayout page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setGravity(Gravity.CENTER);
    page.setPadding(pad, pad, pad, pad);
    allow = button(page, R.string.float_allow, () -> startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))));
    button(page, R.string.float_battery, () -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
    button(page, R.string.float_start, () -> {
      if (!Settings.canDrawOverlays(this)) { allow.performClick(); return; }
      startForegroundService(new Intent(this, FloatService.class));
      moveTaskToBack(true);
    });
    button(page, R.string.float_stop, () -> stopService(new Intent(this, FloatService.class)));
    setContentView(page);
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
      requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 0);
    }
  }

  private Button button(LinearLayout page, int text, Runnable action) {
    Button button = new Button(this);
    button.setText(text);
    button.setAllCaps(false);
    button.setOnClickListener(view -> action.run());
    page.addView(button, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
    return button;
  }

  @Override protected void onResume() {
    super.onResume();
    allow.setEnabled(!Settings.canDrawOverlays(this));
  }
}
