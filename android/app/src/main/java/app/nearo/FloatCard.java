package app.nearo;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.format.DateFormat;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.function.IntConsumer;

/** The small panel that a tap on the room opens. A tap anywhere else closes it. */
@SuppressLint("ViewConstructor")
class FloatCard extends LinearLayout {
  private static final int PAPER = 0xff2f2823, BUTTON = 0xff40372f, CHOSEN = 0xffebc38d, TEXT = 0xfff5e9d8, DARK = 0xff2b2118;
  private final List<Runnable> refreshers = new ArrayList<>();
  private static final String[] KINDS = { "here", "rest", "eat", "cook", "phone", "laptop", "sleep", "out" }; // as in public/status.js
  private static final String[] ICONS = { "🙂", "🛋️", "🍜", "🍲", "📱", "💻", "🌙", "🧳" };
  private static final int[] NAMES = { R.string.status_here, R.string.status_rest, R.string.status_eat, R.string.status_cook,
    R.string.status_phone, R.string.status_laptop, R.string.status_sleep, R.string.status_out };
  private final Runnable outside;
  private final FloatService room;
  private LinearLayout into = this; // where the next row goes

  FloatCard(Context context, FloatService room, Runnable outside) {
    super(context);
    this.outside = outside;
    this.room = room;
    setOrientation(VERTICAL);
    setPadding(dp(12), dp(10), dp(12), dp(10));
    setBackground(shape(PAPER, 20));

    // The other one, and a wave or a heart for them.
    LinearLayout friend = row();
    TextView doing = new TextView(context);
    doing.setTextColor(TEXT);
    doing.setTextSize(15);
    doing.setMaxLines(1);
    doing.setGravity(Gravity.CENTER_VERTICAL);
    doing.setMinHeight(dp(54)); // as high as the buttons beside it
    doing.setPadding(dp(8), 0, dp(4), 0);
    friend.addView(doing, new LayoutParams(0, LayoutParams.MATCH_PARENT, 2));
    View wave = choice(friend, "👋", R.string.float_wave, false, () -> false, () -> room.react("wave"));
    View heart = choice(friend, "❤️", R.string.float_heart, false, () -> false, () -> room.react("heart"));
    refreshers.add(() -> {
      FloatLink link = room.link;
      doing.setText(link.mateHere ? link.mate.name + "  " + icon(link.mate) : link.mate.name.isEmpty() ? "…" : link.mate.name + "  ·");
      doing.setAlpha(link.mateHere ? 1 : .6f);
      for (View button : new View[] { wave, heart }) { button.setEnabled(link.mateHere && link.connected); button.setAlpha(button.isEnabled() ? 1 : .4f); }
    });

    // Your own status, or until when you focus.
    LinearLayout focus = row(), first = row(), second = row();
    TextView until = new TextView(context);
    until.setTextColor(TEXT);
    until.setTextSize(15);
    until.setPadding(dp(8), dp(10), dp(8), dp(10));
    focus.addView(until);
    for (int i = 0; i < KINDS.length; i++) {
      String kind = KINDS[i];
      choice(i < 4 ? first : second, ICONS[i], NAMES[i], true, () -> !state(room.link.me).equals("break") && room.link.me.status.equals(kind), () -> room.link.choose(kind));
    }
    refreshers.add(() -> {
      boolean busy = state(room.link.me).equals("focus");
      focus.setVisibility(busy ? VISIBLE : GONE);
      first.setVisibility(busy ? GONE : VISIBLE);
      second.setVisibility(busy ? GONE : VISIBLE);
      until.setText(room.link.me.up > 0 ? "📖" : "📖  → " + DateFormat.getTimeFormat(context).format(new Date(room.link.me.end)));
    });

    LinearLayout more = new LinearLayout(context);
    more.setOrientation(VERTICAL);
    more.setVisibility(GONE);
    LinearLayout last = row();
    choice(last, "🏠", R.string.float_open, false, () -> false, room::openNearo);
    choice(last, "⚙️", R.string.float_more, false, () -> more.getVisibility() == VISIBLE, () -> more.setVisibility(more.getVisibility() == VISIBLE ? GONE : VISIBLE));
    choice(last, "✕", R.string.float_stop, false, () -> false, room::end);

    addView(more, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
    into = more;
    LinearLayout turns = row();
    turner(turns, "↺", R.string.float_left, () -> room.turn(-1));
    turner(turns, "↻", R.string.float_right, () -> room.turn(1));
    choice(turns, "👆", R.string.float_through, true, () -> false, room::tapThrough);

    LinearLayout modes = row();
    choice(modes, "🧊", R.string.float_live, true, () -> !room.saver, () -> room.setSaver(false));
    choice(modes, "🔋", R.string.float_saver, true, () -> room.saver, () -> room.setSaver(true));

    LinearLayout looks = row();
    look(looks, room, "🛋️", R.string.float_floor, "floor");
    look(looks, room, "🏠", R.string.float_cabin, "cabin");
    look(looks, room, "👥", R.string.float_duo, "duo");

    slider(R.string.float_size, FloatService.SMALLEST, FloatService.LARGEST, room.size, room::setSize);
    slider(R.string.float_opacity, 20, 100, room.opacity, room::setOpacity);
    redraw();
  }

  private static String state(FloatLink.Person who) { return who.state(System.currentTimeMillis()); }

  private static String icon(FloatLink.Person who) {
    switch (state(who)) {
      case "focus": return who.away ? "📱" : "📖";
      case "break": return "☕";
      default:
        if (who.status.equals("custom")) return who.emoji + " " + who.words;
        for (int i = 0; i < KINDS.length; i++) if (KINDS[i].equals(who.status)) return ICONS[i];
        return ICONS[0];
    }
  }

  private interface Check { boolean on(); }

  private void look(LinearLayout row, FloatService room, String icon, int name, String value) {
    choice(row, icon, name, true, () -> room.look.equals(value), () -> room.setLook(value));
  }

  private TextView choice(LinearLayout row, String icon, int name, boolean named, Check check, Runnable action) {
    TextView button = new TextView(getContext());
    button.setText(named ? icon + "\n" + getContext().getString(name) : icon);
    button.setTextSize(named ? 11 : 17);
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
    TextView button = choice(row, icon, name, false, () -> false, step);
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

  private void redraw() { for (Runnable refresher : refreshers) refresher.run(); }

  void refresh() {
    redraw();
    room.moveCard();
  }

  private LinearLayout row() {
    LinearLayout row = new LinearLayout(getContext());
    into.addView(row, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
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
