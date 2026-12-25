package app.nearo;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.view.View;
import java.util.HashMap;
import java.util.Map;

/** What each of the two does: an icon in a small bubble over the head, like public/bubbles.js, in the room's own pixels. */
class FloatBubbles extends View {
  private static final int WIDTH = 22, HEIGHT = 23, BOX = 20, ICON = 14, LARGER = 8; // the box, and a tail below it
  private static final int EDGE = 0xff4a3240, PAPER = 0xfff3dfb8, SHADE = 0xffd9bd8c;
  static final String THOUGHT = "~"; // before an icon: greyer, with dots for a tail
  private final Paint smooth = new Paint(Paint.FILTER_BITMAP_FLAG);
  private final Map<String, Bitmap> drawn = new HashMap<>();
  private final String[] icons = new String[2];
  private final int[][] heads = new int[2][];
  private int roomWidth = 1;

  FloatBubbles(Context context) { super(context); }

  /** heads: just above each, in the room's pixels. No bubble where the icon or the head is null. */
  void show(String[] icons, int[][] heads, int roomWidth) {
    this.roomWidth = Math.max(1, roomWidth);
    for (int seat = 0; seat < 2; seat++) { this.icons[seat] = icons[seat]; this.heads[seat] = heads[seat]; }
    invalidate();
  }

  @Override protected void onDraw(Canvas canvas) {
    boolean both = has(0) && has(1);
    int apart = both ? heads[1][0] - heads[0][0] : WIDTH + 1, close = WIDTH + 1 - Math.abs(apart);
    boolean near = both && close > 0 && Math.abs(heads[1][1] - heads[0][1]) < HEIGHT;
    for (int seat = 0; seat < 2; seat++) {
      if (!has(seat)) continue;
      float aside = near ? close / 2f * ((seat == 1) == (apart >= 0) ? 1 : -1) : 0; // one may stand behind the other
      float unit = getWidth() / (float) roomWidth;
      float left = Math.max(0, Math.min(roomWidth - WIDTH, heads[seat][0] - WIDTH / 2f + aside));
      float top = Math.max(0, heads[seat][1] - HEIGHT - 1);
      canvas.drawBitmap(drawn.computeIfAbsent(icons[seat], FloatBubbles::draw), null, new RectF(left * unit, top * unit, (left + WIDTH) * unit, (top + HEIGHT) * unit), smooth);
    }
  }

  private boolean has(int seat) { return icons[seat] != null && heads[seat] != null; }

  private static Bitmap draw(String icon) {
    boolean thought = icon.startsWith(THOUGHT);
    if (thought) icon = icon.substring(THOUGHT.length());
    Bitmap small = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
    Canvas canvas = new Canvas(small);
    Paint paint = new Paint();
    paint.setColor(EDGE); // with stepped corners
    canvas.drawRect(2, 0, WIDTH - 2, BOX, paint);
    canvas.drawRect(1, 1, WIDTH - 1, BOX - 1, paint);
    canvas.drawRect(0, 2, WIDTH, BOX - 2, paint);
    if (thought) canvas.drawRect(10, BOX + 1, 12, HEIGHT, paint);
    else {
      canvas.drawRect(8, BOX, 14, BOX + 1, paint);
      canvas.drawRect(9, BOX + 1, 13, BOX + 2, paint);
      canvas.drawRect(10, BOX + 2, 12, HEIGHT, paint);
    }
    paint.setColor(thought ? 0xffcfc3c6 : PAPER);
    canvas.drawRect(3, 2, WIDTH - 3, BOX - 2, paint);
    canvas.drawRect(2, 3, WIDTH - 2, BOX - 3, paint);
    paint.setColor(thought ? 0xffb3a5ab : SHADE);
    canvas.drawRect(3, BOX - 3, WIDTH - 3, BOX - 2, paint);
    if (!thought) canvas.drawRect(10, BOX - 2, 12, BOX + 1, paint);
    canvas.drawBitmap(pixels(icon), (WIDTH - ICON) / 2f, 3, null);
    return Bitmap.createScaledBitmap(small, WIDTH * LARGER, HEIGHT * LARGER, false); // so that the pixels stay square
  }

  /** An emoji drawn small, without soft edges, so that it has pixels like the room. */
  private static Bitmap pixels(String emoji) {
    Bitmap image = Bitmap.createBitmap(ICON * 8, ICON * 8, Bitmap.Config.ARGB_8888);
    Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
    ink.setTypeface(Typeface.DEFAULT);
    ink.setTextSize(ICON * 6);
    ink.setColor(EDGE);
    Rect box = new Rect();
    ink.getTextBounds(emoji, 0, emoji.length(), box);
    ink.setTextSize(ICON * 6f * ICON * 8 / Math.max(1, Math.max(box.width(), box.height()))); // fills it, whatever the font
    ink.getTextBounds(emoji, 0, emoji.length(), box);
    new Canvas(image).drawText(emoji, ICON * 4 - box.exactCenterX(), ICON * 4 - box.exactCenterY(), ink);
    for (int size = ICON * 4; size >= ICON; size /= 2) image = Bitmap.createScaledBitmap(image, size, size, true); // by halves, or it misses parts
    for (int y = 0; y < ICON; y++) for (int x = 0; x < ICON; x++) {
      int colour = image.getPixel(x, y);
      image.setPixel(x, y, colour >>> 24 > 110 ? colour | 0xff000000 : 0);
    }
    return image;
  }
}
