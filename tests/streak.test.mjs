import assert from "node:assert/strict";
import test from "node:test";
import { summarizeCourse } from "../src/lib/streak.ts";

const daily = { start: "2026-12-10", end: "2026-12-19", weekdays: [] };

test("calendar displays the exact days of the requested month without changing the streak", () => {
  const result = summarizeCourse(daily, "2026-12-12", ["2026-12-11"], "2024-02");
  assert.equal(result.streak, 1);
  assert.equal(result.days.length, 29);
  assert.equal(result.days.at(-1).date, "2024-02-29");
});

test("an unfinished current day leaves yesterday's streak intact until midnight", () => {
  const completed = ["2026-12-10", "2026-12-11", "2026-12-12"];
  const today = summarizeCourse(daily, "2026-12-13", completed);
  assert.equal(today.streak, 3);
  assert.equal(today.days.find(day => day.date === "2026-12-13")?.status, "today");
  assert.equal(summarizeCourse(daily, "2026-12-14", completed).streak, 0);
  assert.equal(summarizeCourse(daily, "2026-12-14", [...completed, "2026-12-14"]).best, 3);
});

test("unscheduled days do not break a chain, and duplicates do not extend it", () => {
  const weekdays = { ...daily, weekdays: [1, 2, 3, 4, 5] };
  const result = summarizeCourse(weekdays, "2026-12-14", ["2026-12-11", "2026-12-12", "2026-12-14", "2026-12-14"]);
  assert.equal(result.streak, 2);
  assert.equal(result.completedDays, 2);
  assert.equal(result.days.find(day => day.date === "2026-12-12")?.status, "off");
});

test("finished courses retain their recorded streak and never offer unreached milestones", () => {
  const threeDays = { ...daily, end: "2026-12-12" };
  const result = summarizeCourse(threeDays, "2026-12-18", ["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  assert.equal(result.phase, "finished");
  assert.equal(result.streak, 3);
  assert.deepEqual(result.milestones, [{ days: 3, reached: true }]);
  assert.equal(result.days.find(day => day.date === "2026-12-13")?.status, "off");
});

test("upcoming courses show planned dates without counting future confirmations", () => {
  const result = summarizeCourse(daily, "2026-12-09", ["2026-12-10"]);
  assert.equal(result.streak, 0);
  assert.equal(result.phase, "upcoming");
  assert.equal(result.days.find(day => day.date === "2026-12-10")?.status, "planned");
  assert.deepEqual(result.milestones.map(milestone => milestone.days), [3, 7]);
});
