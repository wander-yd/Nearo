package app.nearo.floating;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.util.Log;
import android.view.View;
import java.io.IOException;
import java.io.InputStream;

/** Power saving: one stored picture of the room, seen from one of 40 sides. Draws only when something changes. */
class SheetView extends View {
  static final int ANGLES = 40, ACROSS = 8;
  private final Paint smooth = new Paint(Paint.FILTER_BITMAP_FLAG);
  private Bitmap sheet, side; // side: one picture, enlarged by whole pixels so that they stay square
  private String name;
  private int angle;

  SheetView(Context context) { super(context); }

  void show(String name, int angle) {
    if (!name.equals(this.name)) {
      try (InputStream file = getContext().getAssets().open("sheets/" + name + ".webp")) {
        sheet = BitmapFactory.decodeStream(file);
      } catch (IOException missing) {
        Log.w("NearoFloat", "No picture " + name);
        return;
      }
      this.name = name;
    }
    this.angle = Math.floorMod(angle, ANGLES);
    side = null;
    invalidate();
  }

  /** Lets go of the pictures while the live room is shown. */
  void clear() { sheet = side = null; name = null; invalidate(); }

  int roomWidth() { return sheet == null ? 0 : sheet.getWidth() / ACROSS; }
  int roomHeight() { return sheet == null ? 0 : sheet.getHeight() / (ANGLES / ACROSS); }

  @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) { side = null; }

  @Override protected void onDraw(Canvas canvas) {
    if (sheet == null) return;
    int w = roomWidth(), h = roomHeight();
    if (side == null) {
      int whole = Math.max(1, (int) Math.ceil(getWidth() / (float) w));
      side = Bitmap.createBitmap(w * whole, h * whole, Bitmap.Config.ARGB_8888);
      int x = angle % ACROSS * w, y = angle / ACROSS * h;
      new Canvas(side).drawBitmap(sheet, new Rect(x, y, x + w, y + h), new Rect(0, 0, side.getWidth(), side.getHeight()), new Paint());
    }
    canvas.drawBitmap(side, null, new RectF(0, 0, getWidth(), getHeight()), smooth);
  }
}
