/* ==========================================================================
   Results
   ========================================================================== */

function renderResults() {
  const wrap = el("div", { class: "stack" });
  const rounds = state.results.rounds || [];
  if (rounds.length === 0) {
    wrap.appendChild(emptyPanel("No race results yet."));
    return wrap;
  }
  const round = rounds.find((r) => r.id === state.roundId) || rounds[rounds.length - 1];
  const sessions = round.sessions || [];
  const session = sessions.find((s) => s.id === state.sessionId)
    || sessions.find((s) => s.id === defaultSessionId(round)) || sessions[0];

  /* ---- round + race pickers ---- */
  const roundSel = el("select", { class: "select", "aria-label": "Round", onchange: (e) => {
    state.roundId = e.target.value;
    const r = rounds.find((x) => x.id === state.roundId);
    state.sessionId = r ? defaultSessionId(r) : null;
    render();
  } });
  rounds.forEach((r) => {
    const o = el("option", { value: r.id, text: `R${r.round} ${r.name}${r.cup ? " (" + r.cup + ")" : ""}` });
    if (r.id === round.id) o.selected = true;
    roundSel.appendChild(o);
  });

  const controls = [labelled("Round", roundSel, "field sel")];

  if (session) {
    const idx = sessions.indexOf(session);
    const goTo = (i) => { state.sessionId = sessions[i].id; render(); };
    const raceSel = el("select", { class: "select", "aria-label": "Race", onchange: (e) => { state.sessionId = e.target.value; render(); } });
    sessions.forEach((s) => {
      const o = el("option", { value: s.id, text: s.name + (isCheckpoint(s) ? " (points checkpoint)" : "") });
      if (s === session) o.selected = true;
      raceSel.appendChild(o);
    });
    const prev = el("button", { class: "btn btn-step", type: "button", text: "<", "aria-label": "Previous race", onclick: () => goTo(idx - 1), ...(idx <= 0 ? { disabled: "" } : {}) });
    const next = el("button", { class: "btn btn-step", type: "button", text: ">", "aria-label": "Next race", onclick: () => goTo(idx + 1), ...(idx >= sessions.length - 1 ? { disabled: "" } : {}) });
    controls.push(labelled("Race", el("div", { class: "field-row" }, [
      prev, raceSel, next, el("span", { class: "panel-sub", text: `${idx + 1}/${sessions.length}` }),
    ]), "field grow"));
  }
  wrap.appendChild(pageControls(controls));

  if (!session) {
    wrap.appendChild(emptyPanel("No classification available for this round yet."));
    return wrap;
  }

  /* ---- class chips (the choice carries over when you change race, if that race has the class) ---- */
  const rows = session.rows || [];
  const classes = ["ALL", ...sortClasses(Array.from(new Set(rows.map((r) => (r.cls || "").trim()).filter(Boolean))))];
  const active = classes.includes(state.resultClass) ? state.resultClass : "ALL";

  const holder = el("div");
  const paint = () => {
    holder.innerHTML = "";
    const shown = rows.filter((r) => (active === "ALL" || (r.cls || "").trim() === active)
      && matchesQuery(state.resQuery, r.drivers, r.team, r.car, r.model));
    const tag = isInterim(session) ? " (interim)" : (isCheckpoint(session) ? " (points checkpoint)" : "");
    const box = panel(`${session.name}${tag}`, round.name, classStyle(active).accent);
    if (isInterim(session)) {
      box.appendChild(note("Interim classification during the race, not the final result. The first race in the list is the final.", true));
    } else if (isCheckpoint(session)) {
      box.appendChild(note("Classification at a points checkpoint during the race, not the final result.", true));
    }
    if (rows.length === 0) {
      box.appendChild(el("div", { class: "empty", text: "No classification available for this session yet." }));
    } else if (shown.length === 0) {
      box.appendChild(el("div", { class: "empty", text: "No cars match your search or class." }));
    } else {
      const winLaps = Math.max(0, ...rows.map((r) => r.laps || 0));
      /* Interval = gap to the car directly ahead. The API gives each car's gap to the winner, so the
         interval is the difference between neighbouring cars. Lapped cars only carry the time they
         crossed the line after the winner, which is comparable only within the same laps-down group;
         the first car of such a group has no derivable interval, so it shows laps down instead. */
      const toSec = (t) => {
        const m = /^\+(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(t || "");
        return m ? (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2]) : null;
      };
      const fmtGap = (x) => {
        const v = Math.round(x * 1000) / 1000;
        if (v >= 60) { const mm = Math.floor(v / 60); return `+${mm}:${(v - mm * 60).toFixed(3).padStart(6, "0")}`; }
        return `+${v.toFixed(3)}`;
      };
      const gapMap = new Map();
      let prev = null;
      rows.forEach((r) => {
        const sec = toSec(r.time);
        const down = winLaps && r.laps != null ? winLaps - r.laps : 0;
        if (isGtwc()) { gapMap.set(r, r.time || ""); return; }
        if (sec === null) {
          gapMap.set(r, r.time || "");
          if (!prev && (r.pos || 0) === 1 && r.time) prev = { sec: 0, down: 0 };
          return;
        }
        if (prev && prev.down === down) gapMap.set(r, fmtGap(sec - prev.sec));
        else gapMap.set(r, down > 0 ? `+${down} ${down === 1 ? "Lap" : "Laps"}` : (r.time || ""));
        prev = { sec, down };
      });
      const gapText = (r) => gapMap.get(r) ?? (r.time || "");
      const body = shown.map((r, i) => {
        const pos = r.pos || i + 1;
        return el("tr", { class: pos <= 3 ? "p" + pos : "" }, [
          el("td", { class: "pos", text: String(pos) }),
          el("td", { class: "sub" }, r.car ? [el("span", { class: "carno", text: r.car })] : []),
          el("td", { class: "name" }, (r.drivers || "").split(/,\s*/).filter(Boolean).map((d) => el("div", { text: d }))),
          el("td", { class: "sub", text: r.team || "" }),
          el("td", { class: "sub hide-sm", text: r.model || "" }),
          el("td", { class: "num", text: gapText(r) }),
          el("td", { class: "num", text: r.laps != null ? String(r.laps) : "" }),
        ]);
      });
      box.appendChild(dataTable([
        { text: "Pos" }, { text: "No." }, { text: "Drivers" }, { text: "Team" },
        { text: isGtwc() ? "Car" : "", hide: true }, { text: isGtwc() ? "Best lap" : "Time / interval", num: true }, { text: "Laps", num: true },
      ], body));
      if (state.resQuery.trim() || active !== "ALL") {
        box.appendChild(note(`Showing ${shown.length} of ${rows.length}. ${isGtwc() ? "Positions are the official overall ones." : "Positions are the official class positions."}`));
      }
      box.appendChild(note(isGtwc()
        ? "Best lap is each car's fastest lap. The official table does not list total race times or gaps."
        : "Time / interval is the winner's race time, then each driver's gap to the car directly ahead. The first lapped car of each group shows laps down. Drivers who did not finish show their status."));
    }
    holder.appendChild(box);
  };

  const filters = [];
  if (classes.length > 1) {
    filters.push(classChips(classes.map((c) => ({ key: c, label: c, ...classStyle(c) })), active, (k) => { state.resultClass = k; render(); }));
  }
  filters.push(searchField(state.resQuery, "Search driver, team or car", (q) => { state.resQuery = q; paint(); }));
  wrap.appendChild(pageControls(filters));
  paint();
  wrap.appendChild(holder);
  return wrap;
}
