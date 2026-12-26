package app.nearo;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.TextUtils;
import android.text.format.DateFormat;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.function.IntConsumer;

/** The panel that a tap on the room opens at the bottom of the screen. A tap anywhere else closes it. */
@SuppressLint("ViewConstructor")
class FloatCard extends ScrollView {
  static final int PAPER = 0xff302821, BUTTON = 0xff40352b, CHOSEN = 0xffebc28b, TEXT = 0xfff5e8d5, DARK = 0xff251b15, TRACK = 0xff57483a; // as in public/style.css
  private static final int QUIET = 0xffc9b8a7, LINE = 0xff6d5544, EMPTY = 0xff8d7a68; // other text, lines, and a tile without a picture
  private static final int ACROSS = 4, TILE = 84; // tiles in a row, and how high a picture is
  private final List<Runnable> refreshers = new ArrayList<>(), rings = new ArrayList<>(); // rings: those of the tiles that are there now
  private final Runnable outside;
  private final FloatService room;
  private final FloatActs acts;
  private final LinearLayout all, main, looks; // looks: the second page, with size and look
  private final LinearLayout tiles;
  private final ScrollView shelf;
  private LinearLayout into; // where the next row goes
  private int tab; // of FloatActs.GROUPS
  private String filled = ""; // which tiles are there

  FloatCard(Context context, FloatService room, Runnable outside) {
    super(context);
    this.outside = outside;
    this.room = room;
    acts = new FloatActs(context);
    GradientDrawable paper = shape(PAPER, 0);
    float round = dp(24);
    paper.setCornerRadii(new float[] { round, round, round, round, 0, 0, 0, 0 });
    setBackground(paper);
    all = page(context);
    main = page(context);
    looks = page(context);
    looks.setVisibility(GONE);
    addView(all);
    all.addView(main);
    all.addView(looks);
    into = main;
    head();

    if (!busy() && doing("custom")) tab = FloatActs.OWN;
    tabs();
    tiles = page(context);
    shelf = new Shelf(context);
    shelf.addView(tiles);
    main.addView(shelf, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(TILE + 46))); // one row, and the edge of the next
    View line = new View(context);
    line.setBackgroundColor(TRACK);
    main.addView(line, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(1)));
    buttons();

    into = looks;
    LinearLayout turns = row();
    picture(turns, R.drawable.float_back, R.string.float_back, () -> turnPage(false));
    turner(turns, R.drawable.float_left, R.string.float_left, () -> room.turn(-1));
    turner(turns, R.drawable.float_right, R.string.float_right, () -> room.turn(1));
    choice(turns, "👆", R.string.float_through, () -> false, room::tapThrough);

    LinearLayout modes = row();
    choice(modes, "🧊", R.string.float_live, () -> !room.saver, () -> room.setSaver(false));
    choice(modes, "🔋", R.string.float_saver, () -> room.saver, () -> room.setSaver(true));

    LinearLayout shapes = row();
    look(shapes, room, "🛋️", R.string.float_floor, "floor");
    look(shapes, room, "🏠", R.string.float_cabin, "cabin");
    look(shapes, room, "👥", R.string.float_duo, "duo");

    LinearLayout where = row();
    choice(where, "📌", R.string.float_always, () -> room.always(), () -> room.setAlways(!room.always()));
    choice(where, "🌦️", R.string.float_sky, room::sky, () -> room.setSky(!room.sky()));

    slider(R.string.float_size, FloatService.SMALLEST, FloatService.LARGEST, room.size, room::setSize);
    slider(R.string.float_opacity, 20, 100, room.opacity, room::setOpacity);
    redraw();
  }

  /** The other one and what they do, with a wave or a heart for them. During your own focus, below it, until when. */
  private void head() {
    Context context = getContext();
    LinearLayout row = row(), words = page(context), first = new LinearLayout(context);
    row.setGravity(Gravity.CENTER_VERTICAL);
    TextView name = text(18, TEXT), does = text(15, QUIET), mine = text(13, QUIET);
    name.setTypeface(null, Typeface.BOLD);
    does.setPadding(dp(10), 0, 0, 0);
    first.setGravity(Gravity.CENTER_VERTICAL);
    first.addView(name);
    first.addView(does, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
    words.addView(first);
    words.addView(mine);
    row.addView(words, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
    View[] greetings = { greeting(row, "👋", R.string.float_wave, "wave"), greeting(row, "❤️", R.string.float_heart, "heart") };
    refreshers.add(() -> {
      FloatLink link = room.link;
      FloatLink.Person me = link.me;
      name.setText(link.mate.name.isEmpty() ? "…" : link.mate.name);
      does.setText(link.mateHere ? told(context, link.mate) : context.getString(R.string.float_gone));
      mine.setVisibility(busy() ? VISIBLE : GONE);
      mine.setText((me.name.isEmpty() ? "" : me.name + "  ") + icon(me) + (me.up > 0 ? "" : "  → " + DateFormat.getTimeFormat(context).format(new Date(me.end))));
      for (View button : greetings) { button.setEnabled(link.mateHere && link.connected); button.setAlpha(button.isEnabled() ? 1 : .4f); }
    });
  }

  private View greeting(LinearLayout row, String icon, int name, String kind) {
    TextView button = text(20, TEXT);
    button.setText(icon);
    button.setGravity(Gravity.CENTER);
    round(row, button, name, BUTTON, () -> room.react(kind));
    ((LinearLayout.LayoutParams) button.getLayoutParams()).leftMargin = dp(8);
    return button;
  }

  private void tabs() {
    LinearLayout row = row();
    ((LinearLayout.LayoutParams) row.getLayoutParams()).setMargins(0, dp(6), 0, dp(6));
    for (int group = 0; group < FloatActs.GROUPS.length; group++) {
      int own = group;
      LinearLayout button = page(getContext());
      TextView name = text(15, QUIET);
      name.setText(FloatActs.GROUPS[group]);
      name.setGravity(Gravity.CENTER);
      View line = new View(getContext());
      button.addView(name, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(43)));
      button.addView(line, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(3)));
      button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x40f5e8d5), null, shape(TEXT, dp(8))));
      button.setOnClickListener(view -> { tab = own; shelf.scrollTo(0, 0); refresh(); });
      row.addView(button, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
      refreshers.add(() -> {
        boolean on = tab == own;
        name.setTextColor(on ? TEXT : QUIET);
        name.setTypeface(null, on ? Typeface.BOLD : Typeface.NORMAL);
        line.setBackgroundColor(on ? CHOSEN : TRACK);
        button.setSelected(on);
      });
    }
  }

  /** The tiles of the tab. They stay as they are while the card shows them, so that nothing moves under the finger. */
  private void fill() {
    boolean busy = busy();
    String now = tab + " " + busy;
    if (now.equals(filled)) return;
    filled = now;
    tiles.removeAllViews();
    rings.clear();
    LinearLayout row = null;
    int at = 0;
    for (FloatActs.One one : acts.under(tab, busy)) {
      if (at++ % ACROSS == 0) row = shelfRow();
      Tile picture = new Tile(getContext(), acts.picture(one), one.icon());
      TextView name = cell(row, picture, one.name(getContext()), () -> { acts.used(one, busy()); room.link.choose(one); });
      rings.add(() -> {
        boolean on = doing(one);
        picture.choose(on);
        name.setTextColor(on ? Color.WHITE : 0xffe4d6c5);
        name.setTypeface(null, on ? Typeface.BOLD : Typeface.NORMAL);
        ((View) name.getParent()).setSelected(on);
      });
    }
    if (tab == FloatActs.OWN) { // writing needs the keyboard, and so Nearo itself
      if (at % ACROSS == 0) row = shelfRow();
      cell(row, new Tile(getContext(), null, null), getContext().getString(R.string.float_new), () -> room.openNearo(true));
    }
  }

  private LinearLayout shelfRow() {
    LinearLayout row = new LinearLayout(getContext());
    row.setWeightSum(ACROSS); // the last ones are as wide as those above
    tiles.addView(row);
    return row;
  }

  private TextView cell(LinearLayout row, Tile picture, String name, Runnable action) {
    LinearLayout cell = page(getContext());
    cell.addView(picture, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(TILE + 2 * Tile.AROUND)));
    TextView label = text(13, 0xffe4d6c5);
    label.setText(name);
    label.setGravity(Gravity.CENTER_HORIZONTAL);
    cell.addView(label, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(24)));
    cell.setContentDescription(name);
    cell.setOnClickListener(view -> { action.run(); refresh(); });
    row.addView(cell, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
    return label;
  }

  private boolean busy() { return state(room.link.me).equals("focus"); }

  private boolean doing(String status) { return state(room.link.me).equals("idle") && room.link.me.status.equals(status); }

  /** Whether they do this now; during a break they do nothing. */
  private boolean doing(FloatActs.One one) {
    FloatLink.Person me = room.link.me;
    if (busy()) return one.same(me.act, me.own == null ? "" : me.own.optString("emoji"), me.own == null ? "" : me.own.optString("words"));
    return doing(one.act()) && one.same(me.status, me.emoji, me.words);
  }

  /** A focus, the music, and the ways out of the card. */
  private void buttons() {
    Context context = getContext();
    LinearLayout row = row();
    row.setGravity(Gravity.CENTER_VERTICAL);
    ((LinearLayout.LayoutParams) row.getLayoutParams()).topMargin = dp(12);
    ImageView focus = round(row, R.drawable.float_begin, R.string.float_begin, CHOSEN, () -> {
      if (busy()) { room.stopFocus(); postDelayed(this::refresh, 8100); }
      else if (room.link.canUndo()) room.undoStop();
      else room.startFocus(acts);
    });
    refreshers.add(() -> {
      boolean undo = room.link.canUndo();
      focus.setImageResource(busy() ? R.drawable.float_stop : undo ? R.drawable.float_undo : R.drawable.float_begin);
      focus.setContentDescription(context.getString(busy() ? R.string.float_stop : undo ? R.string.float_undo : R.string.float_begin));
    });

    LinearLayout music = new LinearLayout(context);
    GradientDrawable edge = shape(0, dp(25));
    edge.setStroke(dp(1), LINE);
    music.setBackground(edge);
    music.setPadding(dp(1), dp(1), dp(1), dp(1));
    LinearLayout.LayoutParams beside = new LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT);
    beside.leftMargin = dp(8);
    row.addView(music, beside);
    round(music, R.drawable.float_previous, R.string.float_previous, 0, () -> room.music("previous"));
    ImageView play = round(music, R.drawable.float_play, R.string.float_play, 0, () -> room.music(room.playing() ? "pause" : "play"));
    round(music, R.drawable.float_next, R.string.float_next, 0, () -> room.music("next"));
    refreshers.add(() -> {
      play.setImageResource(room.playing() ? R.drawable.float_pause : R.drawable.float_play);
      play.setContentDescription(context.getString(room.playing() ? R.string.float_pause : R.string.float_play));
    });

    row.addView(new View(context), new LinearLayout.LayoutParams(0, 1, 1));
    round(row, R.drawable.float_cabin, R.string.float_open, 0, room::openNearo);
    round(row, R.drawable.float_set, R.string.float_looks, 0, () -> turnPage(true));
    round(row, R.drawable.float_down, R.string.float_put, 0, room::putAway);
  }

  private ImageView round(LinearLayout row, int icon, int name, int color, Runnable action) {
    ImageView button = new ImageView(getContext());
    button.setImageResource(icon);
    button.setColorFilter(color == CHOSEN ? DARK : TEXT);
    button.setScaleType(ImageView.ScaleType.CENTER);
    round(row, button, name, color, action);
    return button;
  }

  private void round(LinearLayout row, View button, int name, int color, Runnable action) {
    button.setBackground(new RippleDrawable(ColorStateList.valueOf(color == CHOSEN ? 0x40251b15 : 0x40f5e8d5), shape(color, dp(24)), shape(TEXT, dp(24))));
    button.setContentDescription(getContext().getString(name));
    button.setOnClickListener(view -> { action.run(); refresh(); });
    row.addView(button, new LinearLayout.LayoutParams(dp(48), dp(48)));
  }

  private TextView text(int size, int color) {
    TextView text = new TextView(getContext());
    text.setTextSize(size);
    text.setTextColor(color);
    text.setSingleLine();
    text.setEllipsize(TextUtils.TruncateAt.END);
    return text;
  }

  /** The picture of one thing to do, a big icon where there is none, or a + (no icon). A gold ring when it is chosen. */
  private class Tile extends View {
    static final int AROUND = 5; // for the ring
    private final Bitmap picture;
    private final String icon;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF box = new RectF();
    private final Path corners = new Path();
    private boolean chosen;

    Tile(Context context, Bitmap picture, String icon) {
      super(context);
      this.picture = picture;
      this.icon = icon;
      paint.setTextAlign(Paint.Align.CENTER);
      paint.setTextSize(dp(30));
    }

    void choose(boolean on) { if (chosen != on) { chosen = on; invalidate(); } }

    @Override protected void onSizeChanged(int width, int height, int before, int then) {
      box.set(dp(AROUND), dp(AROUND), width - dp(AROUND), height - dp(AROUND));
      corners.reset();
      corners.addRoundRect(box, dp(16), dp(16), Path.Direction.CW);
    }

    private void ring(Canvas canvas, float outside, float wide, float corner) {
      paint.setStyle(Paint.Style.STROKE);
      paint.setStrokeWidth(wide);
      paint.setColor(CHOSEN);
      canvas.drawRoundRect(box.left - outside, box.top - outside, box.right + outside, box.bottom + outside, corner, corner, paint);
      paint.setStyle(Paint.Style.FILL);
    }

    @Override protected void onDraw(Canvas canvas) {
      float middle = box.centerY() - (paint.ascent() + paint.descent()) / 2;
      if (icon == null) {
        ring(canvas, -dp(1), dp(2), dp(15));
        canvas.drawText("+", box.centerX(), middle, paint);
        return;
      }
      paint.setColor(EMPTY);
      canvas.drawPath(corners, paint);
      if (picture == null) { paint.setColor(TEXT); canvas.drawText(icon, box.centerX(), middle, paint); }
      else {
        // Whole pixels stay sharp and the edge stays smooth: the picture is the colour of the rounded shape.
        BitmapShader pixels = new BitmapShader(picture, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        float scale = Math.max(box.width(), box.height()) / picture.getWidth();
        Matrix place = new Matrix();
        place.setScale(scale, scale);
        place.postTranslate(box.centerX() - picture.getWidth() * scale / 2, box.top);
        pixels.setLocalMatrix(place);
        paint.setShader(pixels);
        paint.setFilterBitmap(false);
        canvas.drawPath(corners, paint);
        paint.setShader(null);
      }
      if (chosen) ring(canvas, dp(3.5f), dp(3), dp(19.5f));
    }
  }

  /** Scrolls by itself, also inside a card that has to scroll on a phone held sideways. */
  private static class Shelf extends ScrollView {
    Shelf(Context context) { super(context); setVerticalScrollBarEnabled(false); }

    @Override public boolean dispatchTouchEvent(MotionEvent event) {
      if (event.getActionMasked() == MotionEvent.ACTION_DOWN && (canScrollVertically(1) || canScrollVertically(-1))) getParent().requestDisallowInterceptTouchEvent(true);
      return super.dispatchTouchEvent(event);
    }
  }

  private LinearLayout page(Context context) {
    LinearLayout page = new LinearLayout(context);
    page.setOrientation(LinearLayout.VERTICAL);
    return page;
  }

  private void turnPage(boolean second) {
    main.setVisibility(second ? GONE : VISIBLE);
    looks.setVisibility(second ? VISIBLE : GONE);
  }

  /** Room for the phone's own buttons below the card's. */
  void standOn(int below) { all.setPadding(dp(16), dp(12), dp(16), dp(12) + below); }

  /** The other one's name and what they do. */
  static String describe(Context context, FloatLink link) {
    if (link.mateHere) return link.mate.name + "  " + icon(link.mate);
    return link.mate.name.isEmpty() ? "…" : link.mate.name + "  " + context.getString(R.string.float_gone);
  }

  private static String state(FloatLink.Person who) { return who.state(System.currentTimeMillis()); }

  static boolean justHere(FloatLink.Person who) { return state(who).equals("idle") && who.status.equals("here"); }

  /** The icon alone, for the bubble over their head. */
  static String emoji(FloatLink.Person who) {
    switch (state(who)) {
      case "focus":
        if (who.away) return "📱";
        return who.act.equals("custom") && who.own != null ? any(who.own.optString("emoji")) : FloatActs.icon(who.act, "📖");
      case "break": return "☕";
      default: return who.status.equals("custom") ? any(who.emoji) : FloatActs.icon(who.status, "🙂");
    }
  }

  private static String any(String emoji) { return emoji.isEmpty() ? "💬" : emoji; }

  /** With the words of their own. */
  private static String icon(FloatLink.Person who) {
    boolean focus = state(who).equals("focus");
    if (focus && !who.away && who.act.equals("custom") && who.own != null) return (who.own.optString("emoji") + " " + who.own.optString("words")).trim();
    if (state(who).equals("idle") && who.status.equals("custom")) return (who.emoji + " " + who.words).trim();
    return emoji(who);
  }

  /** The same with the name of it, where it has one. */
  private static String told(Context context, FloatLink.Person who) {
    boolean focus = state(who).equals("focus");
    String doing = focus ? who.away ? "phone" : who.act : state(who).equals("idle") ? who.status : "";
    return (icon(who) + "  " + FloatActs.name(context, doing)).trim();
  }

  private interface Check { boolean on(); }

  private void look(LinearLayout row, FloatService room, String icon, int name, String value) {
    choice(row, icon, name, () -> room.look.equals(value), () -> room.setLook(value));
  }

  private TextView choice(LinearLayout row, String icon, int name, Check check, Runnable action) {
    TextView button = new TextView(getContext());
    button.setText(icon + "\n" + getContext().getString(name));
    button.setTextSize(13);
    button.setGravity(Gravity.CENTER);
    button.setMaxLines(2);
    button.setPadding(dp(2), dp(6), dp(2), dp(6));
    button.setMinHeight(dp(48));
    button.setContentDescription(getContext().getString(name));
    button.setOnClickListener(view -> { action.run(); refresh(); });
    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, LayoutParams.MATCH_PARENT, 1);
    params.setMargins(dp(3), dp(3), dp(3), dp(3));
    row.addView(button, params);
    refreshers.add(() -> {
      paint(button, check.on() ? CHOSEN : BUTTON);
      button.setTextColor(check.on() ? DARK : TEXT);
      button.setTypeface(null, check.on() ? Typeface.BOLD : Typeface.NORMAL);
      button.setSelected(check.on());
    });
    return button;
  }

  /** A drawn icon alone. */
  private ImageView picture(LinearLayout row, int icon, int name, Runnable action) {
    ImageView button = new ImageView(getContext());
    button.setImageResource(icon);
    button.setColorFilter(TEXT);
    button.setScaleType(ImageView.ScaleType.CENTER);
    paint(button, BUTTON);
    button.setContentDescription(getContext().getString(name));
    button.setOnClickListener(view -> { action.run(); refresh(); });
    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, LayoutParams.MATCH_PARENT, 1);
    params.setMargins(dp(3), dp(3), dp(3), dp(3));
    button.setMinimumHeight(dp(48));
    row.addView(button, params);
    return button;
  }

  /** Turns one step on a tap and keeps turning while held. */
  @SuppressLint("ClickableViewAccessibility")
  private void turner(LinearLayout row, int icon, int name, Runnable step) {
    ImageView button = picture(row, icon, name, step);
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
    label.setTextSize(13);
    row.addView(label, new LinearLayout.LayoutParams(dp(64), LayoutParams.WRAP_CONTENT));
    SeekBar bar = new SeekBar(getContext());
    bar.setMin(min);
    bar.setMax(max);
    bar.setProgress(value);
    bar.setProgressTintList(ColorStateList.valueOf(CHOSEN));
    bar.setThumbTintList(ColorStateList.valueOf(CHOSEN));
    bar.setProgressBackgroundTintList(ColorStateList.valueOf(TRACK));
    bar.setContentDescription(getContext().getString(name));
    bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
      @Override public void onProgressChanged(SeekBar bar, int value, boolean byHand) { if (byHand) change.accept(value); }
      @Override public void onStartTrackingTouch(SeekBar bar) { }
      @Override public void onStopTrackingTouch(SeekBar bar) { }
    });
    row.addView(bar, new LinearLayout.LayoutParams(0, dp(44), 1));
  }

  private void redraw() {
    fill();
    for (Runnable refresher : refreshers) refresher.run();
    for (Runnable ring : rings) ring.run();
  }

  void refresh() {
    redraw();
    room.moveCard();
  }

  private LinearLayout row() {
    LinearLayout row = new LinearLayout(getContext());
    into.addView(row, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
    return row;
  }

  /** A button's colour, which lights up under the finger. The same drawing stays, or the light would stop at once. */
  private void paint(View button, int color) {
    if (!(button.getBackground() instanceof RippleDrawable)) {
      float round = dp(12);
      button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x40ffffff), shape(color, round), shape(TEXT, round)));
    }
    RippleDrawable paper = (RippleDrawable) button.getBackground();
    ((GradientDrawable) paper.getDrawable(0)).setColor(color);
    paper.setColor(ColorStateList.valueOf(color == CHOSEN ? 0x40251b15 : 0x40f5e8d5));
  }

  static GradientDrawable shape(int color, float corner) {
    GradientDrawable shape = new GradientDrawable();
    shape.setColor(color);
    shape.setCornerRadius(corner);
    return shape;
  }
  private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }

  @SuppressLint("ClickableViewAccessibility")
  @Override public boolean onTouchEvent(MotionEvent event) {
    if (event.getActionMasked() == MotionEvent.ACTION_OUTSIDE) { outside.run(); return true; }
    super.onTouchEvent(event); // on a phone held sideways it scrolls
    return true;
  }
}
