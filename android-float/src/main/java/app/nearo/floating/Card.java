package app.nearo.floating;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import java.util.function.IntConsumer;

/** The small panel that a tap on the room opens. A tap anywhere else closes it. */
@SuppressLint("ViewConstructor")
class Card extends LinearLayout {
  private static final int PAPER = 0xff2f2823, BUTTON = 0xff40372f, CHOSEN = 0xffebc38d, TEXT = 0xfff5e9d8, DARK = 0xff2b2118;
  private final List<Runnable> refreshers = new ArrayList<>();
  private final Runnable outside;

  Card(Context context, FloatService room, Runnable outside) {
    super(context);
    this.outside = outside;
    setOrientation(VERTICAL);
    setPadding(dp(12), dp(10), dp(12), dp(10));
    setBackground(shape(PAPER, 20));

    LinearLayout top = row();
    turner(top, "↺", R.string.float_left, () -> room.turn(-1));
    turner(top, "↻", R.string.float_right, () -> room.turn(1));
    choice(top, "👆", R.string.float_through, () -> false, room::tapThrough);
    choice(top, "✕", R.string.float_stop, () -> false, room::stopSelf);

    LinearLayout modes = row();
    choice(modes, "🧊", R.string.float_live, () -> !room.saver, () -> room.setSaver(false));
    choice(modes, "🔋", R.string.float_saver, () -> room.saver, () -> room.setSaver(true));

    LinearLayout looks = row();
    look(looks, room, "🛋️", R.string.float_floor, "floor");
    look(looks, room, "🏠", R.string.float_cabin, "cabin");
    look(looks, room, "👥", R.string.float_duo, "duo");

    LinearLayout statuses = row();
    status(statuses, room, "✏️", R.string.float_focus, "focus");
    status(statuses, room, "😌", R.string.float_rest, "rest");
    status(statuses, room, "🍜", R.string.float_eat, "eat");
    status(statuses, room, "🌙", R.string.float_away, "away");

    slider(R.string.float_size, FloatService.SMALLEST, FloatService.LARGEST, room.size, room::setSize);
    slider(R.string.float_opacity, 20, 100, room.opacity, room::setOpacity);
    refresh();
  }

  private interface Check { boolean on(); }

  private void look(LinearLayout row, FloatService room, String icon, int name, String value) {
    choice(row, icon, name, () -> room.look.equals(value), () -> room.setLook(value));
  }
  private void status(LinearLayout row, FloatService room, String icon, int name, String value) {
    choice(row, icon, name, () -> room.status.equals(value), () -> room.setStatus(value));
  }

  private TextView choice(LinearLayout row, String icon, int name, Check check, Runnable action) {
    TextView button = new TextView(getContext());
    button.setText(icon + "\n" + getContext().getString(name));
    button.setTextSize(11);
    button.setGravity(Gravity.CENTER);
    button.setMaxLines(2);
    button.setPadding(dp(2), dp(6), dp(2), dp(6));
    button.setMinHeight(dp(48));
    button.setContentDescription(getContext().getString(name));
    button.setOnClickListener(view -> { action.run(); refresh(); });
    LayoutParams params = new LayoutParams(0, LayoutParams.MATCH_PARENT, 1);
    params.setMargins(dp(3), dp(3), dp(3), dp(3));
    row.addView(button, params);
    refreshers.add(() -> {
      button.setBackground(shape(check.on() ? CHOSEN : BUTTON, 12));
      button.setTextColor(check.on() ? DARK : TEXT);
      button.setTypeface(null, check.on() ? Typeface.BOLD : Typeface.NORMAL);
      button.setSelected(check.on());
    });
    return button;
  }

  /** Turns one step on a tap and keeps turning while held. */
  @SuppressLint("ClickableViewAccessibility")
  private void turner(LinearLayout row, String icon, int name, Runnable step) {
    TextView button = choice(row, icon, name, () -> false, step);
    Runnable again = new Runnable() {
      @Override public void run() { step.run(); button.postDelayed(this, 90); }
    };
    button.setOnTouchListener((view, event) -> {
      if (event.getActionMasked() == MotionEvent.ACTION_DOWN) button.postDelayed(again, 350);
      if (event.getActionMasked() == MotionEvent.ACTION_UP || event.getActionMasked() == MotionEvent.ACTION_CANCEL) button.removeCallbacks(again);
      return false;
    });
  }

  private void slider(int name, int min, int max, int value, IntConsumer change) {
    LinearLayout row = row();
    row.setGravity(Gravity.CENTER_VERTICAL);
    TextView label = new TextView(getContext());
    label.setText(name);
    label.setTextColor(TEXT);
    label.setTextSize(12);
    row.addView(label, new LayoutParams(dp(64), LayoutParams.WRAP_CONTENT));
    SeekBar bar = new SeekBar(getContext());
    bar.setMin(min);
    bar.setMax(max);
    bar.setProgress(value);
    bar.setContentDescription(getContext().getString(name));
    bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
      @Override public void onProgressChanged(SeekBar bar, int value, boolean byHand) { if (byHand) change.accept(value); }
      @Override public void onStartTrackingTouch(SeekBar bar) { }
      @Override public void onStopTrackingTouch(SeekBar bar) { }
    });
    row.addView(bar, new LayoutParams(0, dp(40), 1));
  }

  void refresh() { for (Runnable refresher : refreshers) refresher.run(); }

  private LinearLayout row() {
    LinearLayout row = new LinearLayout(getContext());
    addView(row, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
    return row;
  }
  private GradientDrawable shape(int color, int corner) {
    GradientDrawable shape = new GradientDrawable();
    shape.setColor(color);
    shape.setCornerRadius(dp(corner));
    return shape;
  }
  private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }

  @SuppressLint("ClickableViewAccessibility")
  @Override public boolean onTouchEvent(MotionEvent event) {
    if (event.getActionMasked() == MotionEvent.ACTION_OUTSIDE) outside.run();
    return true;
  }
}
