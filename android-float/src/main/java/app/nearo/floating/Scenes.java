package app.nearo.floating;

import java.util.Calendar;

/** Pretend statuses, until this is connected to Nearo. sheets.mjs reads the seats from here too. */
final class Scenes {
  static final String[][] SEATS = {
    { "focus", "{\"pose\":\"focus\"},{\"pose\":\"laptop\"}" },
    { "rest", "{\"pose\":\"rest\"},{\"pose\":\"phone\"}" },
    { "eat", "{\"pose\":\"focus\"},{\"pose\":\"eat\"}" },
    { "away", "{\"pose\":\"focus\"},{\"pet\":true,\"asleep\":true,\"plans\":\"sleep\"}" },
  };

  /** The same hours as the site. */
  static String time() {
    int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
    return hour >= 7 && hour < 17 ? "day" : hour >= 17 && hour < 19 ? "evening" : "night";
  }

  static String scene(String status, String time) {
    String seats = SEATS[0][1];
    for (String[] each : SEATS) if (each[0].equals(status)) seats = each[1];
    return "{\"time\":\"" + time + "\",\"lampOn\":" + !time.equals("day") + ",\"seats\":[" + seats + "]}";
  }
}
