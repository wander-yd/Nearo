package app.nearo;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.view.MotionEvent;
import android.view.View;
import java.util.List;

/** All that is left at the edge of the screen when the room is pushed all the way in: a paper tab with what the other one does. */
@SuppressLint("ViewConstructor")
class FloatTab extends View {
  static final int WIDTH = 44, HEIGHT = 60; // dp to touch; what is drawn is smaller
  private static final int DRAWN = 28, ABOVE = 4, ROUND = 9;
  private static final int EDGE = 0xff4a3240, PAPER = 0xfff3dfb8, GREY = 0xffcfc3c6; // as FloatBubbles
  private final View room; // it follows the finger, here too
  private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private String icon = "";
  private boolean right, gone;

  FloatTab(Context context, View room) { super(context); this.room = room; }

  /** right: at that edge of the screen. gone: the other one is not there. */
  void show(String icon, boolean right, boolean gone) {
    if (icon.equals(this.icon) && right == this.right && gone == this.gone) return;
    this.icon = icon;
    this.right = right;
    this.gone = gone;
    invalidate();
  }

  @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
    setSystemGestureExclusionRects(List.of(new Rect(0, 0, getWidth(), getHeight()))); // or pulling them out would be Android's Back
  }

  @SuppressLint("ClickableViewAccessibility")
  @Override public boolean onTouchEvent(MotionEvent event) {
    int what = event.getActionMasked();
    return what == MotionEvent.ACTION_POINTER_DOWN || what == MotionEvent.ACTION_POINTER_UP || room.onTouchEvent(event); // too small for two fingers
  }

  @Override public boolean performClick() { super.performClick(); return room.performClick(); } // a screen reader's tap

  @Override protected void onDraw(Canvas canvas) {
    float dp = getWidth() / (float) WIDTH, round = ROUND * dp, line = 2 * dp;
    float left = right ? getWidth() - DRAWN * dp : -round, end = right ? getWidth() + round : DRAWN * dp; // its far corners are off the screen
    RectF box = new RectF(left, ABOVE * dp, end, getHeight() - ABOVE * dp);
    paint.setColor(EDGE);
    canvas.drawRoundRect(box, round, round, paint);
    box.inset(line, line);
    paint.setColor(gone ? GREY : PAPER);
    canvas.drawRoundRect(box, round - line, round - line, paint);
    paint.setColor(EDGE);
    paint.setTextSize(17 * dp);
    paint.setTextAlign(Paint.Align.CENTER);
    float middle = right ? getWidth() - (DRAWN - 2) / 2f * dp : (DRAWN - 2) / 2f * dp;
    canvas.drawText(icon, middle, getHeight() / 2f - (paint.ascent() + paint.descent()) / 2, paint);
  }
}
