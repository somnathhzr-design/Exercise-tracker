# Progress plan: consistency and strength

Status: **proposed, not approved.** This plan uses only the tables that already exist. No schema change, no new table, no new trigger. Every number is calculated when the screen opens.

---

## 1. What we can use (existing data only)

| Table | Used for |
|---|---|
| `workout_logs` | One row per workout: date, session. Source for "completed" and for the strength history. |
| `set_logs` | Reps, value (kg, km, or level), and the exercise for each set. Source for strength. |
| `exercises` | Name, load type (weight, difficulty, distance), icon, archived flag. |
| `sessions` | Name, icon, archived flag. |
| `weekly_plan` | Which weekdays have sessions (planned) and which are rest. |
| `plan_exceptions` | Vacations (excluded from consistency) and rest rows (manual, or auto = missed). |
| `app_state` | `first_open_date`. Days before it are "not tracked" and are left out. |

Not available, so not planned: a history of weekly plan changes, body weight in these charts (that is the next plan), and set timestamps (empty until the set timer).

**Known limit:** the weekly plan has no history. If you change the plan, past days that have not yet been recorded by the catch-up are read against the new plan. Once a day is recorded as `auto` rest or as a workout, it no longer changes. Keep this in mind when reading old weeks.

---

## 2. Consistency

### 2.1 Definitions

Each date gets one of the statuses that already exists in `js/day-status.js`. The consistency rules use them as follows:

| Status | Counts as | Notes |
|---|---|---|
| Workout, on a planned weekday | **Completed** | Counts toward the percentage. |
| Missed (`auto` rest on a working weekday) | **Missed** | Counts toward the percentage. |
| Workout, on a rest or vacation day | **Extra** | Shown separately. Not in the percentage. |
| Vacation | Excluded | Not in the percentage. |
| Weekly rest day, nothing planned | Excluded | Not in the percentage. |
| Not tracked (before first open) | Excluded | Not in the percentage. |
| Future date | Excluded | Not in the percentage. |

**Consistency % = Completed ÷ (Completed + Missed).** If the denominator is 0, show "No planned workouts yet" instead of a number.

### 2.2 What the screen shows

1. **Headline:** this week's percentage, and the last 4 weeks' percentage, with the number of completed and missed workouts beside each.
2. **Weekly bars:** one bar per week for the last 12 weeks. A bar shows the percentage. A faint marker shows the number of extra workouts.
3. **Calendar heatmap:** a grid of the last 12 weeks, one square per day, using the day status colours and shapes from `UI-REVIEW.md` (section 3, item 1). Tapping a square opens that day on the Today tab.

### 2.3 Data and logic

- Build one function, `dailyStatuses(from, to)`, that returns one status per date. It reuses `getDayStatus` from `day-status.js`, so the rules are written only once.
- Aggregate those results into weeks in JavaScript.
- Week boundaries use Monday to Sunday, the same as the week strip.

### 2.4 Edge cases to test

- A week with no planned days (all rest or all vacation): show a dash, not 0%.
- A workout logged on a vacation day: counts as extra, not completed.
- The first week the app was used: partial weeks before `first_open_date` are excluded.
- A missed day that was later logged: the day is a workout, so it is completed, not missed.

---

## 3. Strength

### 3.1 Per-session numbers, calculated from `set_logs`

**Decided 13 December:** the strength measure is the estimated one-rep max (Epley). The reps × weight score was dropped.

For each exercise and each workout date:

| Measure | Calculation | Load types |
|---|---|---|
| Top weight | Highest `value` among the weight sets | Weight |
| Max reps | Highest `reps` in any single set | Weight (other types show 1) |
| Estimated one-rep max (e1RM) | For each set: weight × (1 + reps ÷ 30). Take the highest. | Weight |
| Volume | Sum of weight × reps for all sets | Weight |
| Top level | Highest `value` | Difficulty |
| Total distance | Sum of `value` | Distance |

**e1RM outlier rule (decided 13 December):** sets with more than 15 reps are excluded from the e1RM as outliers. Those sets still count toward top weight, max reps, and volume. Label the e1RM line with this rule.

### 3.2 What the screen shows

1. **Exercise picker:** a list of exercises that have at least one logged set. Archived exercises stay in the list, so old history can still be viewed.
2. **Records card** for the chosen exercise: best top weight, best e1RM, and max reps, each with the date it was set.
3. **Strength chart:** one point per workout date, with two lines. Top weight is the solid line, and e1RM is the dashed line. Each record is marked with a dot.
4. **Volume chart:** bars per workout date. This is optional for version 1 of this screen.
5. **Time range:** 4 weeks, 12 weeks, or all time. The default is 12 weeks.
6. **Non-weight exercises:** difficulty shows the top level per date as a line, and distance shows the total per date as bars. No e1RM is calculated.

### 3.3 Data and logic

- Build one query that joins `set_logs` to `workout_logs` on `workout_log_id`, and groups by `log_date` and `exercise_id`.
- Reuse `exerciseStats` and `lastTime` from `js/data/log-data.js` where they already do the job, so the Today tab and the Progress tab agree.
- Convert stored values (kg, km) to the profile's units only at display time, using the existing helpers in `js/units.js`.

### 3.4 Edge cases to test

- An exercise logged only once: show one point and no trend line.
- A set with a blank value or zero reps: left out of all measures.
- A typo fixed by editing a set: charts update, because they are calculated, not stored.
- Switching units: only the labels and numbers change, never the points.
- An exercise renamed after logging: history shows the current name, and the link to the exercise is unchanged.
- Reps of 1 on weight exercises (the default): e1RM equals the weight, which is correct.

---

## 4. Where it lives

- **Recommended:** a new **Progress** tab, with two sections: "Consistency" at the top and "Strength" below it.
- **Alternative:** put both inside the User tab. This makes that tab longer, and it mixes data entry with analysis.

---

## 5. Drawing the charts

- **Decided 13 December:** draw the charts as plain SVG in our own code. No new library, so no new licence check, and the CLAUDE.md rule on dependencies is respected. The charts are simple enough: bars, lines, dots, and a grid.
- **Alternative:** add a small charting library. This is quicker to build, but adds a dependency and a licence check.

---

## 6. Build phases

Each phase ends with a checkpoint, as in `CLAUDE.md`.

- **Phase P1 — Data layer (no screen):** write `js/data/progress-data.js` with `dailyStatuses`, the weekly consistency summary, and the per-exercise strength summary. Add a test file in `tests/`, in the same pattern as the existing tests, with cases for every edge case in sections 2.4 and 3.4. **Checkpoint:** all tests pass.
- **Phase P2 — Consistency screen:** the headline numbers, weekly bars, and calendar heatmap in the Progress tab. **Checkpoint:** compared against a hand count for one week.
- **Phase P3 — Strength screen:** exercise picker, records card, strength chart, and time range. **Checkpoint:** records checked against the Today tab's "best" figures.
- **Phase P4 — Extras:** volume chart, difficulty and distance charts, and rep-range filter. **Checkpoint:** user approval.
- **Phase P5 — Mobile polish:** phone layout, colour contrast, and the iPhone check, as in Phase 6.

---

## 7. Decisions

**Decided 13 December:**
1. Progress is a **new tab**.
3. Consistency window: **12 weeks**.
5. Extra workouts appear on the consistency chart as a **separate marker**, outside the percentage.

**Decided 13 December:**
- 2. Charts are drawn in **plain SVG**, with no library.
- 6. Strength measure: **estimated one-rep max (Epley)**. Sets above **15 reps** are excluded from it as outliers. The reps × weight score was dropped.

**To confirm:**
- 4. Strength default range: recorded as "weeks," and I've assumed **12 weeks**, to match consistency. Tell me if you meant 4.

**Earlier questions, for reference:**

1. **Where should the Progress screens live?** A new tab (recommended), or inside the User tab?
2. **Charts drawn in plain SVG (recommended) or with a library?**
3. **Consistency window:** 12 weeks (recommended) or all history?
4. **Strength default time range:** 12 weeks (recommended) or all time?
5. **Should extra workouts on rest or vacation days appear on the consistency chart?** I recommend yes, as a separate marker, outside the percentage.
6. **Should the e1RM be shown for sets over 10 reps?** I recommend no, with the label explaining why.
