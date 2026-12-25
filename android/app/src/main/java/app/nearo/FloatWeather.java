package app.nearo;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.View;

/**
 * Rain or snow over the floating room, out of a small cloud, in the room's own pixels. Only for the looks without a
 * window: in the whole cabin the window shows the weather, as in Nearo.
 */
@SuppressLint("ViewConstructor")
class FloatWeather extends View {
  private static final long STEP = 140;
  // The cloud, a letter for each pixel: edge, light, shade.
  private static final String[] CLOUD = {
    "..............eeeeee....................",
    "............eelllllleee.................",
    "...........ellllllllllle...eeeee........",
    "......eeeeellllllllllllleeellllle.......",
    "....eellllllllllllllllllllllllllleee....",
    "...elllllllllllllllllllllllllllllllle...",
    "..elllllllllllllllllllllllllllllllllle..",
    ".elllssllllllllssssllllllllssslllllllle.",
    ".essssssssssssssssssssssssssssssssssse..",
    "..eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee...",
  };
  private final Paint paint = new Paint();
  private String weather = "clear";
  private int across = 1, down = 1, beat;
  private float foot = 1;
  private boolean awake;
  private final Runnable next = new Runnable() {
    @Override public void run() { beat++; invalidate(); postDelayed(this, STEP); }
  };

  FloatWeather(Context context) { super(context); setVisibility(GONE); }

  /** The room is this many of its pixels wide and high, and stands this far down. */
  void fit(int across, int down, float foot) { this.across = across; this.down = down; this.foot = foot; invalidate(); }

  void show(String weather, boolean awake) {
    if (weather.equals(this.weather) && awake == this.awake) return;
    this.weather = weather;
    this.awake = awake;
    boolean falls = !weather.equals("clear");
    setVisibility(falls ? VISIBLE : GONE);
    removeCallbacks(next);
    if (falls && awake) next.run();
  }

  @Override protected void onDetachedFromWindow() { removeCallbacks(next); awake = false; super.onDetachedFromWindow(); }

  private static int dice(int n) { n = (n ^ 61 ^ n >>> 16) * 9; n = (n ^ n >>> 4) * 0x27d4eb2d; return (n ^ n >>> 15) & 0xffff; }

  @Override protected void onDraw(Canvas canvas) {
    float pixel = getWidth() / (float) across;
    int wide = CLOUD[0].length(), high = CLOUD.length, times = across > 200 ? 3 : 2; // so many pixels of the room for one of the cloud
    int left = (across - wide * times) / 2, under = high * times, ground = Math.round(down * foot) - 2;
    boolean snow = weather.equals("snow");
    canvas.save();
    canvas.scale(pixel, pixel);
    // Drops first, so that they come out from behind the cloud.
    int drops = snow ? 16 : 20, way = Math.max(1, ground - under + 6), speed = snow ? 2 : 9;
    for (int i = 0; i < drops; i++) {
      int fallen = beat * speed + dice(i) % way, trip = fallen / way, y = under - 6 + fallen % way;
      int x = left + 6 + dice(i * 31 + trip * 7) % (wide * times - 12);
      if (snow) {
        x += dice(i + y / 8) % 3 - 1;
        paint.setColor(0xff9fb4d6);
        canvas.drawRect(x - 1, y - 1, x + 3, y + 3, paint);
        paint.setColor(0xffffffff);
        canvas.drawRect(x, y, x + 2, y + 2, paint);
      } else {
        paint.setColor(0xe65f94d0);
        canvas.drawRect(x, y, x + 1.4f, Math.min(ground, y + 6), paint);
      }
    }
    for (int row = 0; row < high; row++) for (int from = 0, to; from < wide; from = to) {
      char one = CLOUD[row].charAt(from);
      for (to = from + 1; to < wide && CLOUD[row].charAt(to) == one;) to++;
      if (one == '.') continue;
      paint.setColor(one == 'e' ? 0xff59627a : one == 's' ? 0xffb4bfd2 : 0xffe6ebf4);
      canvas.drawRect(left + from * times, row * times, left + to * times, (row + 1) * times, paint);
    }
    canvas.restore();
  }
}
