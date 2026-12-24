export type PerfTier = 7_000 | 15_000 | 30_000;

/**
 * Upper limits in milliseconds at 4x CPU throttling (see DEVELOPING.md, "Performance budgets").
 *
 * Set from sixteen runs on an Apple M2 Max (2026-11-13). Only tests that started with the machine
 * at most 30 % busy count (in the last three runs also after the measurement; `BUSY_LIMIT` in
 * perf.ts), five to thirteen values per budget; the comments give their median / maximum. Each
 * budget is that maximum plus 30 %, but at least plus 50 ms, rounded up to 10 ms (100 ms from one
 * second, 1,000 ms from ten seconds), so the spread between runs passes and a clear slowdown
 * fails. A budget is never below the one for fewer brews: the work grows with the brews.
 * Lower a budget when the app gets faster; raise one only with a reason.
 *
 * The values are from before entries carried change info and before the brew charts were
 * measured until their painting ends (about 50 ms later than the last long task). Four runs
 * after both changes (2026-11-13) stayed within every budget although the machine was 39 to
 * 99 % busy, so no budget was changed; the brew charts used up to 90 % of theirs. Derive the
 * budgets again when the machine is idle.
 *
 * The 30,000-brew budgets are from six runs on the same machine (2026-11-15), three to six
 * values per budget by the same rule.
 *
 * `beanDeleteWithBrews` is from only three runs (2026-11-15, machine 8 to 22 % busy), by the
 * same rule. Deleting the 200 brews one by one took 51 s with 15,000 brews before.
 *
 * `millDeleteWithBrews`, `waterDeleteWithBrews` and `beanListOpenByLastUse` are from three runs
 * (2026-11-16, machine 7 to 21 % busy), by the same rule. The grinder has 2,483 / 5,311 / 10,639
 * brews; deleting the 2,483 brews one by one took 223 s with 7,000 brews before, and while every
 * card of the grinders that are left counted its beans brew by brew when the list is built
 * again, the values were 585 / 1,185 / 3,453 ms. The toast shows before or after the list is
 * built, so `visible` in the `PERF` line is not the time of the deletion alone. The water has
 * 1,801 / 3,875 / 7,814 brews, which are saved once without it. While the sort by last use went
 * through all brews for both beans of every comparison, one run took 3,150 / 5,448 / 9,372 ms.
 *
 * `beanFilterOpen` and `beanFilterOpenLongestFrame` are from three runs (2026-12-18, machine 21 to
 * 86 % busy), by the same rule; "(7,000)" marks a budget raised to the one for fewer brews.
 * Provisional until runs on an idle machine. While every opening of the sheet copied all beans
 * deeply for each count, two runs took 244 to 281 ms with a longest frame of 150 to 167 ms.
 *
 * `brewFormOpen` and `brewFormOpenLongestFrame` are from four runs (2026-12-18, machine 9 to
 * 28 % busy, three or four values per budget), by the rule above; with 15,000 and 30,000 brews
 * they keep the larger budget of fewer brews. The longest frame runs from the tap. Before the
 * form was built in steps (one frame for the bean and method, one for the fields down to the
 * graph, two fields per frame after it) it was 217 / 233 / 250 ms (median) and its budget
 * 340 ms, whatever the number of brews.
 * `brewFormOpenLongestFrame` is from four further runs (2026-12-18, machine 8 to 21 % busy, 12
 * values per budget) after the bar "Brewing" was built a frame after the form: 83 / 100 ms for
 * every number of brews, so 150 ms. Interleaved runs of the commit before: 100 / 100–117 ms.
 *
 * Since 2026-12-22 the frames of a tap are timed by the clock, no longer by the time each was due,
 * which hid the delay of a frame and added it to the next one. Three runs per number of brews
 * (machine 12 to 24 % busy) gave 64 to 99 ms for `brewFormOpenLongestFrame` and 42 to 47 ms for
 * `beanFilterOpenLongestFrame`, so both budgets stay.
 *
 * `brewListScroll` and `brewListScrollLongestFrame` are from scrolling 300 screen heights from the
 * top, four to five values per budget from two runs (2026-12-03, machine 14 to 28 % busy).
 * `brewListScrollLongestFrame` follows the rule above. `brewListScroll` is the time per screen
 * height: the maximum plus 30 %, rounded up to whole milliseconds, as the 50 ms minimum does not
 * fit a value this small; that would be 26 and 30 ms for 15,000 and 30,000 brews (one value of
 * 22.5 ms at 28 % busy), so they keep the 24 ms set from scrolling to the end (2026-11-23), which
 * every value stayed within. Before, the test scrolled to the end of the list: 24.5 / 52.2 /
 * 108.2 s and longest frames up to 224 ms, as more frames give the longest one more chances.
 *
 * `brewListOpen` and `brewListScrollLongestFrame` are from three runs (2026-12-18, machine 7 to
 * 38 % busy), by the rule above, after the cards measured their values together in one layout and
 * kept the widths measured before. Three runs of the commit before took 243 to 278 / 279 to 292 /
 * 352 to 399 ms to open (longest task 92 to 187 ms), with longest frames of 87 to 119 ms.
 *
 * `search` is from three runs (2026-12-18, machine 12 to 95 % busy, so by the maximum of all
 * three), after the search looked at each bean once per search instead of once per brew and the
 * suggestions were counted when the field gets the focus. Three runs of the commit before took
 * 117 to 193 ms (longest task 110 to 184 ms, 180 ms at 30,000 brews); now 75 to 93 ms (longest
 * task 67 to 84 ms).
 *
 * `searchClear` is from three runs (2026-12-18, machine 8 to 29 % busy), by the rule above, after
 * clearing the search showed the rows built before it again instead of building them for all
 * brews; three runs of the commit before took 46 to 65 ms (longest task up to 59 ms).
 */
export interface Budget {
  /** Navigation start until the home screen shows the brew count. */
  startVisible: number;
  /** Until the main thread is also quiet (no long task for one second). */
  startInteractive: number;
  /** Brews tab until the newest brew is shown and the main thread is quiet. */
  brewListOpen: number;
  /** Scrolling the current brews 300 screen heights, three per frame: time per screen height. */
  brewListScroll: number;
  brewListScrollLongestFrame: number;
  /** Search in the brew list until the list shows the matches, after the field's debounce. */
  search: number;
  /** Clearing that search until the list shows the newest brews again, after the debounce. */
  searchClear: number;
  /** "New brew" on Home until the form's fields are shown and the main thread is quiet. */
  brewFormOpen: number;
  brewFormOpenLongestFrame: number;
  beanListOpen: number;
  /** The same with the current beans sorted by "recently used", newest first. */
  beanListOpenByLastUse: number;
  /**
   * The sheet "Sort and filter" of the bean list, from the tap until it shows and the main thread
   * is quiet, and the longest frame meanwhile.
   */
  beanFilterOpen: number;
  beanFilterOpenLongestFrame: number;
  /**
   * Profile > Green beans with 500 green beans and every bean roasted from one, until the cards
   * show and the main thread is quiet. Provisional (the bean list's) until the first runs on an
   * idle machine.
   */
  greenBeanListOpen: number;
  /**
   * Deleting a bean with 200 brews, from the answer to the question until the list has lost the
   * bean and the main thread is quiet.
   */
  beanDeleteWithBrews: number;
  /**
   * Deleting the grinder with the most brews, about a third of all, from the answer to the
   * question until the toast says so and the main thread is quiet. The list of the grinders that
   * are left is built again within that time.
   */
  millDeleteWithBrews: number;
  /**
   * Deleting the water with the most brews, about a quarter of all, from the answer to the
   * question until the toast says so and the main thread is quiet. The brews stay and are saved
   * once without the water.
   */
  waterDeleteWithBrews: number;
  /** Profile > Statistics until the overview counts the brews and the main thread is quiet. */
  statisticsOpen: number;
  /** The page Brews of the statistics until its charts show and the main thread is quiet. */
  statisticsBrewCharts: number;
  /**
   * "As a table" of the brews per day over all time (summed up per month) until the table shows
   * and the main thread is quiet. Provisional until the first runs on an idle machine.
   */
  statisticsDayTable: number;
  /**
   * The page Beans of the statistics until its charts show, and again after choosing the
   * available beans. Provisional until the first runs on an idle machine.
   */
  statisticsBeanCharts: number;
  /**
   * Settings > Export, from the tap until the app hands the ZIP to the browser, without the delay
   * before the download.
   */
  export: number;
  /**
   * Settings > Import, from the moment the app gets the file until "Import successful" shows,
   * without the time the question whether to replace all data is open.
   */
  import: number;
}

/**
 * Fixed waits of the app inside a measured flow, in milliseconds. They are taken off a value
 * before it is compared with its budget, so a budget and its reserve cover the app's work only.
 */
export const FIXED_DELAYS = {
  /** `BrewPage.searchDebounce`: the brew list searches after a pause in typing. */
  search: 300,
  /** The same debounce, as the field is emptied by typing. */
  searchClear: 300,
  /** `setTimeout(…, 250)` in `UIFileHelper.exportFileInBrowser()`. */
  export: 250,
} as const satisfies Partial<Record<keyof Budget, number>>;

export const BUDGETS: Record<PerfTier, Budget> = {
  7_000: {
    startVisible: 3_900, // 2,438 / 2,926
    startInteractive: 4_000, // 2,541 / 3,044
    brewListOpen: 380, // 227 / 292
    brewListScroll: 24, // 17.8 / 18.1
    brewListScrollLongestFrame: 140, // 83 / 86
    search: 150, // 78 / 93
    searchClear: 110, // 51 / 54
    brewFormOpen: 410, // 220 / 314
    brewFormOpenLongestFrame: 150, // 83 / 100
    beanListOpen: 640, // 414 / 488
    beanListOpenByLastUse: 540, // 399 / 414
    beanFilterOpen: 250, // 177 / 187
    beanFilterOpenLongestFrame: 140, // 67 / 83
    greenBeanListOpen: 640, // provisional
    beanDeleteWithBrews: 600, // 438 / 458
    millDeleteWithBrews: 540, // 408 / 410
    waterDeleteWithBrews: 700, // 508 / 533
    statisticsOpen: 140, // 74 / 81
    statisticsBrewCharts: 330, // 228 / 250
    statisticsDayTable: 200, // provisional
    statisticsBeanCharts: 330, // provisional
    export: 1_000, // 748 / 763
    import: 2_000, // 1,138 / 1,515
  },
  15_000: {
    startVisible: 3_900, // 2,752 / 2,904
    startInteractive: 4_000, // 2,855 / 3,011
    brewListOpen: 380, // 248 / 255 (7,000)
    brewListScroll: 24, // 19.0 / 20.0
    brewListScrollLongestFrame: 140, // 78 / 88
    search: 150, // 83 / 86
    searchClear: 110, // 55 / 57
    brewFormOpen: 410, // 222 / 224
    brewFormOpenLongestFrame: 150, // 83 / 100
    beanListOpen: 640, // 414 / 432
    beanListOpenByLastUse: 540, // 403 / 411
    beanFilterOpen: 250, // 146 / 147 (7,000)
    beanFilterOpenLongestFrame: 140, // 50 / 50 (7,000)
    greenBeanListOpen: 640, // provisional
    beanDeleteWithBrews: 740, // 562 / 565
    millDeleteWithBrews: 660, // 500 / 503
    waterDeleteWithBrews: 1_100, // 766 / 789
    statisticsOpen: 160, // 85 / 101
    statisticsBrewCharts: 450, // 320 / 340
    statisticsDayTable: 250, // provisional
    statisticsBeanCharts: 450, // provisional
    export: 1_900, // 1,364 / 1,395
    import: 3_600, // 1,892 / 2,716 (once; otherwise at most 2,028)
  },
  30_000: {
    startVisible: 3_900, // 1,998 / 2,007
    startInteractive: 4_000, // 2,116 / 2,129
    brewListOpen: 420, // 305 / 316
    brewListScroll: 24, // 19.2 / 22.5
    brewListScrollLongestFrame: 150, // 93 / 94
    search: 150, // 92 / 93
    searchClear: 120, // 54 / 61
    brewFormOpen: 720, // 521 / 548
    brewFormOpenLongestFrame: 150, // 83 / 100
    beanListOpen: 680, // 459 / 519
    beanListOpenByLastUse: 550, // 406 / 418
    beanFilterOpen: 250, // 145 / 162 (7,000)
    beanFilterOpenLongestFrame: 140, // 50 / 50 (7,000)
    greenBeanListOpen: 680, // provisional
    beanDeleteWithBrews: 1_300, // 853 / 954
    millDeleteWithBrews: 970, // 726 / 741
    waterDeleteWithBrews: 1_700, // 1,254 / 1,265
    statisticsOpen: 210, // 112 / 154
    statisticsBrewCharts: 710, // 531 / 541
    statisticsDayTable: 300, // provisional
    statisticsBeanCharts: 710, // provisional
    export: 2_300, // 1,588 / 1,760
    import: 5_300, // 3,420 / 4,009
  },
};

/**
 * Upper limits for the live graph while a brew runs (e2e/perf/live-graph.perf.ts), per 30 s window
 * at 4x CPU throttling, in milliseconds.
 *
 * From three runs of each test on an Apple M2 Max (2026-11-29), machine 7 % busy for the brew
 * form and 7 to 8 % for the maximized graph, so all three count for each view (`BUSY_LIMIT`). The
 * comments give the maximum of the early (0–30 s) and the late window (30–60 s, 300 values per
 * line), which are each checked. Each budget is that maximum plus 30 %, but at least plus 50 ms,
 * rounded up to 10 ms, as for `BUDGETS`; `p95Frame` is the maximum plus 30 % rounded up to whole
 * milliseconds, as the 50 ms minimum does not fit a value this small (it would allow 14 fps).
 * No run had a long task. Earlier runs at 25 % busy had up to 658 ms of long tasks in the
 * maximized late window, tasks of 50 to 53 ms just over the 50 ms at which a task counts as long,
 * so that sum jumps on a machine that is not idle.
 *
 * The maximized test starts its windows only after the graph is maximized, so both windows show
 * the maximized graph; the brew runs from before. Its late window used to cost more than the early
 * one (p95 frames of 42 to 49 ms against 24 to 31 ms): the brew form's graph went on drawing
 * underneath, and the simulation threw pressure and temperature across the whole axis every
 * 100 ms, so the software rasterizer of headless Chromium filled ever more zigzag lines. Since the
 * form's graph pauses while maximized and the simulation wanders like a real reading, the
 * maximized budgets come from three runs of the production build on the same machine
 * (2026-12-07, machine 11 to 19 % busy): p95 frames 18 ms in both windows, no long task; before,
 * in a run at 27 % busy, 27 / 45 ms and 712 ms of long tasks in the late window.
 */
export interface LiveGraphBudget {
  /** 95th percentile of the frame intervals. */
  p95Frame: number;
  longestFrame: number;
  /** Sum of the long tasks in the window. */
  longTasksTotal: number;
  /** Longest time the graph showed old values; the simulation sends a value every 100 ms. */
  longestPaintGap: number;
}

export const LIVE_GRAPH_BUDGETS: Record<'form' | 'maximized', LiveGraphBudget> =
  {
    form: {
      p95Frame: 25, // 19
      longestFrame: 90, // 34
      longTasksTotal: 50, // 0
      longestPaintGap: 170, // 119
    },
    maximized: {
      p95Frame: 24, // 18
      longestFrame: 90, // 33
      longTasksTotal: 50, // 0
      longestPaintGap: 170, // 117
    },
  };

// NOT SET YET, the values are only printed: the start that opens the live view by itself, also with
// milliseconds, and the way back into the form (`live view …` of e2e/perf/live-graph.perf.ts), and
// changing preparation and grinder in the open form (`… change` of e2e/perf/large-data.perf.ts).
// Three runs on an idle machine give their budgets, by the rule of `BUDGETS`.

export type ShotTier = 10_000 | 30_000;

/**
 * Upper limits in milliseconds for the barista mode (`baristamode.perf.ts`, 1,000 brews next to
 * the shots), by the same rule as above, from three runs on the same Apple M2 Max (2026-11-29,
 * machine 6 to 21 % busy) after the shot list and the statistics moved to the shot store. The
 * comments give median / maximum. The charts were measured on canvases, without the 150 ms the
 * page then waited before it drew them; they are cards of text now and have not been measured
 * again since.
 *
 * Before the move, on the same machine (two runs with 10,000 shots, three with 30,000), the shot
 * list opened in 155 / 158 and 187 / 189 ms; it now builds the shot store first, which a visit of
 * the statistics would otherwise have done. The statistics opened in 381 / 385 and 462 / 464 ms;
 * the charts of all time took 2,312 / 2,444 and 5,094 / 5,362 ms, with a longest task of up to
 * 4,347 ms, because every shot was formatted once per bucket and program.
 */
export interface ShotBudget {
  /** Navigation start until the home screen is interactive, with the shots stored. */
  shotStart: number;
  /** Shot list until the first card is shown and the main thread is quiet. */
  shotListOpen: number;
  /** Statistics until the count of all shots is shown and the main thread is quiet. */
  shotStatisticsOpen: number;
  /** From opening the statistics until the charts of the day are drawn. */
  shotDailyCharts: number;
  /** From the tap on week, month or all time until their charts are drawn. */
  shotWindowCharts: number;
}

export const SHOT_BUDGETS: Record<ShotTier, ShotBudget> = {
  10_000: {
    shotStart: 2_000, // 1,394 / 1,472
    shotListOpen: 340, // 258 / 260
    shotStatisticsOpen: 620, // 451 / 473
    shotDailyCharts: 1_800, // 1,343 / 1,369
    shotWindowCharts: 1_400, // 1,046 / 1,064
  },
  30_000: {
    shotStart: 2_100, // 1,443 / 1,545
    shotListOpen: 700, // 498 / 538
    shotStatisticsOpen: 970, // 675 / 740
    shotDailyCharts: 2_200, // 1,566 / 1,640
    shotWindowCharts: 1_500, // 1,045 / 1,079
  },
};
