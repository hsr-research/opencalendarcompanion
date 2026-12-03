// Run with: node --test tests/calendar-week-numbers.test.cjs
// Exercise the actual UI functions without opening the app or signing in.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/OpenCalendarCompanion/wwwroot/app.js"), "utf8");
// Extracts the app functions needed for the calendar tests.
function section(start, end) {
  const first = source.indexOf(start), last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `Missing UI section: ${start}`);
  return source.slice(first, last);
}
// Creates a minimal UI context to test dates and rendering without opening the app.
function ui() {
  const elements = new Map();
  const element = () => ({ replaceChildren(...children) { this.children = children; } });
  const context = vm.createContext({
    Date, Intl,
    state: { selected: new Date(2026, 11, 3) },
    $: (id) => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
    h: (tag, props, ...children) => ({ tag, props: props || {}, children: children.flat(),
      append(...items) { this.children.push(...items); } }),
    icon: () => ({}), eventsOn: () => [],
    select: (date) => { context.state.selected = date; },
  });
  vm.runInContext(section("// ---------- dates ----------", "// ---------- colors ----------") +
    section("function renderWeek()", "function statusClasses") +
    section("// ---------- month picker ----------", "// ---------- actions ----------"), context);
  return { context, elements, run: (code) => vm.runInContext(code, context) };
}

test("ISO weeks and Monday starts across year boundaries and daylight saving", () => {
  const oldTimezone = process.env.TZ;
  try {
    for (const zone of ["UTC", "Europe/Stockholm", "America/New_York"]) {
      process.env.TZ = zone;
      const { run } = ui();
      for (const [date, year, number, monday] of [
        ["2020-12-31", 2020, 53, "2020-12-28"],
        ["2021-01-01", 2020, 53, "2020-12-28"],
        ["2021-01-03", 2020, 53, "2020-12-28"],
        ["2021-01-04", 2021, 1, "2021-01-04"],
        ["2024-02-29", 2024, 9, "2024-02-26"],
        ["2024-12-30", 2025, 1, "2024-12-30"],
        ["2026-03-29", 2026, 13, "2026-03-23"],
        ["2026-03-30", 2026, 14, "2026-03-30"],
        ["2026-10-25", 2026, 43, "2026-10-19"],
        ["2026-10-26", 2026, 44, "2026-10-26"],
        ["2026-12-03", 2026, 49, "2026-11-30"],
        ["2027-01-01", 2026, 53, "2026-12-28"],
        ["2027-01-03", 2026, 53, "2026-12-28"],
        ["2027-01-04", 2027, 1, "2027-01-04"],
      ]) {
        const result = run(`isoWeek(new Date("${date}T12:00:00"))`);
        assert.equal(result.year, year, `${zone} ${date} ISO year`);
        assert.equal(result.number, number, `${zone} ${date} ISO week`);
        assert.equal(run(`localIso(weekStart(new Date("${date}T12:00:00"))).slice(0, 10)`), monday);
      }
    }
  } finally {
    if (oldTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = oldTimezone;
  }
});

test("week strip updates its label and keeps Sunday in the same ISO week", () => {
  const { run, elements } = ui();
  run("renderWeek()");
  assert.equal(elements.get("weekNumber").textContent, "Week 49");
  const days = elements.get("days").children;
  assert.deepEqual(days.map((d) => d.children[1].children[0]), ["30", "1", "2", "3", "4", "5", "6"]);
  days[6].props.onclick();
  run("renderWeek()");
  assert.equal(elements.get("weekNumber").textContent, "Week 49");
  run("state.selected = new Date(2027, 0, 1); renderWeek()");
  assert.equal(elements.get("weekNumber").textContent, "Week 53");
  assert.equal(elements.get("weekNumber").title, "ISO week 53, 2026");
  run("state.selected = addDays(state.selected, 7); renderWeek()");
  assert.equal(elements.get("weekNumber").textContent, "Week 1");
});

test("month picker aligns six week numbers with Monday-to-Sunday rows", () => {
  const { run, elements, context } = ui();
  run("pickerMonth = new Date(2027, 0, 1); renderPicker()");
  const grid = elements.get("monthPicker").children[1];
  assert.equal(grid.children.length, 8 + 6 * 8);
  assert.equal(grid.children[0].children[0], "Wk");
  assert.deepEqual(grid.children.filter((c) => c.props.class?.includes("mp-week-number")).map((c) => c.children[0]),
    ["53", "1", "2", "3", "4", "5"]);
  for (let row = 0; row < 6; row++) {
    for (let day = 0; day < 7; day++) {
      const cell = grid.children[8 + row * 8 + 1 + day];
      assert.equal(cell.tag, "button");
      cell.props.onclick();
      assert.equal(context.state.selected.getDay(), (day + 1) % 7);
    }
  }
  // Month navigation rebuilds the gutter as well as the dates.
  elements.get("monthPicker").children[0].children[2].props.onclick();
  assert.equal(elements.get("monthPicker").children[1].children[8].children[0], "5");
});
