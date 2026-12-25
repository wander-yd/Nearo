package app.nearo;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.view.View;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * Power saving: one stored picture of the room, seen from one of 40 sides. Draws only when something changes.
 * Until the first picture is there it shows Nearo's icon.
 */
class FloatPicture extends View {
  private static final int ANGLES = 40, ACROSS = 8;
  private static final String HEADS = "heads "; // desk.js writes them behind the picture
  private final Paint smooth = new Paint(Paint.FILTER_BITMAP_FLAG);
  private Bitmap sheet, side; // side: one picture, enlarged by whole pixels so that they stay square
  private String name;
  private String[] heads = {};
  private int angle;

  FloatPicture(Context context) { super(context); }

  /** Returns whether the picture could be read. */
  boolean show(File file, String name) {
    if (name.equals(this.name)) return true;
    Bitmap next = null;
    try {
      byte[] all = Files.readAllBytes(file.toPath());
      next = BitmapFactory.decodeByteArray(all, 0, all.length);
      int tail = Math.min(all.length, 4000);
      String end = new String(all, all.length - tail, tail, StandardCharsets.ISO_8859_1);
      int from = end.lastIndexOf(HEADS);
      heads = from < 0 ? new String[0] : end.substring(from + HEADS.length()).trim().split(" ");
    } catch (IOException gone) { /* no picture */ }
    if (next == null) return false;
    sheet = next;
    this.name = name;
    side = null;
    invalidate();
    return true;
  }

  void turnTo(int angle) {
    this.angle = Math.floorMod(angle, ANGLES);
    side = null;
    invalidate();
  }

  /** Lets go of the pictures while the live room is shown. */
  void clear() { sheet = side = null; name = null; invalidate(); }

  int roomWidth() { return sheet == null ? 0 : sheet.getWidth() / ACROSS; }
  int roomHeight() { return sheet == null ? 0 : sheet.getHeight() / (ANGLES / ACROSS); }

  /** How far down this side something is drawn, as a part of its height; 0 without a picture. */
  float foot() {
    if (sheet == null) return 0;
    int w = roomWidth(), h = roomHeight(), left = angle % ACROSS * w, top = angle / ACROSS * h;
    int[] row = new int[w];
    for (int y = h - 1; y >= 0; y--) {
      sheet.getPixels(row, 0, w, left, top + y, w, 1);
      for (int pixel : row) if (pixel >>> 24 > 40) return (y + 1f) / h;
    }
    return 0;
  }

  /** Just above the head of the person in this seat, in the room's pixels, or null. */
  int[] head(int seat) {
    int at = (angle * 2 + seat) * 2;
    try {
      return heads.length < at + 2 ? null : new int[] { Integer.parseInt(heads[at]), Integer.parseInt(heads[at + 1]) };
    } catch (NumberFormatException odd) {
      return null;
    }
  }

  @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) { side = null; }

  @Override protected void onDraw(Canvas canvas) {
    if (sheet == null) {
      Drawable icon = getContext().getDrawable(R.mipmap.icon);
      int size = Math.min(getWidth(), getHeight()) / 2, left = (getWidth() - size) / 2, top = (getHeight() - size) / 2;
      icon.setBounds(left, top, left + size, top + size);
      icon.draw(canvas);
      return;
    }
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
