(() => {
  const players = ["Mert", "Fert", "Gert"];
  const [headers, ...rows] = window.wrestleGamePayoutRows;
  const columns = Object.fromEntries(headers.map((header, index) => [header, index]));
  const cell = (row, header) => row[columns[header]];
  const normalize = value => String(value ?? "").trim().toLowerCase().replace(/[’`]/g, "'");
  const matchKey = (night, code, name) =>
    normalize(night).replace(/^night\s+/, "") + ":" + normalize(code || name);

  function rank(totals) {
    const standings = players.map(player => ({ player, score: Math.round(totals[player]) }))
      .sort((a, b) => b.score - a.score);
    return standings.map((entry, index) => ({
      ...entry, rank: index && standings[index - 1].score === entry.score
        ? standings.findIndex(other => other.score === entry.score) + 1 : index + 1
    }));
  }

  // SummerSlam's sheet reuses match codes each night. Its tracker numbers
  // matches across both nights, so use match names to join its second night.
  const useMatchName = (event, night) => event === "SLAM2026" && normalize(night).endsWith("2");

  const events = new Map();
  for (const row of rows) {
    const id = cell(row, "EventID");
    if (!events.has(id)) events.set(id, { years: new Set(), matches: new Map() });
    const event = events.get(id);
    event.years.add(String(cell(row, "WrestleYear")));
    const night = cell(row, "Night");
    const code = useMatchName(id, night) ? "" : cell(row, "Match Code");
    const key = matchKey(night, code, cell(row, "Match"));
    if (!event.matches.has(key)) event.matches.set(key, []);
    event.matches.get(key).push(row);
  }

  for (const [id, event] of events) {
    event.totals = Object.fromEntries(players.map(player => [player, 0]));
    event.missing = new Set();
    event.finalMatches = 0;
    for (const [key, match] of event.matches) {
      const results = match.map(row => normalize(cell(row, "Result")));
      const winners = results.filter(result => result === "w").length;
      // The SummerSlam tracker recognizes an all-loss match as settled.
      const final = (winners === 1 || (id === "SLAM2026" && winners === 0)) &&
        results.every(result => result === "w" || result === "l");
      if (final) event.finalMatches++;
      const payouts = {};
      for (const player of players) {
        const recorded = match.map(row => cell(row, player + "Payout"));
        const missing = match.some((row, i) => Number(cell(row, player + "Wager")) > 0 &&
          !Number.isFinite(recorded[i]));
        const values = recorded.filter(Number.isFinite);
        if (final && missing) event.missing.add(player);
        payouts[player] = final && !missing && values.length
          ? values.reduce((sum, amount) => sum + amount, 0) : null;
        if (final) event.totals[player] += values.reduce((sum, amount) => sum + amount, 0);
      }
      event.matches.set(key, payouts);
    }
    event.complete = event.finalMatches === event.matches.size && !event.missing.size;
    event.standings = rank(event.totals);
  }

  function matchPayout(event, row, player) {
    const night = row.night || 1;
    const code = useMatchName(event, night) ? "" : row.matchCode;
    return events.get(event)?.matches.get(matchKey(night, code, row.match))?.[player] ?? null;
  }

  function eventStatus(event) {
    if (!event) return "Sheet data unavailable";
    if (event.complete) return "Final";
    if (event.missing.size) return "Payouts pending";
    return event.finalMatches ? "Provisional" : "Pending";
  }

  function winnerText(standings, label) {
    const names = standings.filter(entry => entry.rank === 1).map(entry => entry.player);
    return (names.length > 1 ? "Joint " + label.toLowerCase() + "s" : label) + ": " + names.join(", ");
  }

  for (const panel of document.querySelectorAll("[data-payout-event]")) {
    const event = events.get(panel.dataset.payoutEvent);
    const status = eventStatus(event);
    const summary = event?.finalMatches ? event.standings.map(({ player, score, rank }) =>
      '<div><strong>' + (event.complete ? rank + '. ' : '') + player + '</strong> · ' +
      (event.missing.has(player) ? 'TBD' : score + ' pts') + '</div>').join("") : "";
    panel.innerHTML = '<div><strong>' + (event?.complete ? winnerText(event.standings, "Event winner") : status) +
      '</strong></div>' + summary;
  }

  function renderSeason(grid, completed, names, winningsLabel) {
    const cashByPlace = [40, 0, -40];
    const standings = players.map(player => {
      const eventsWon = [];
      let total = 0;
      let cash = 0;
      let losses = 0;
      for (const [id, event] of completed) {
        total += event.totals[player];
        const { rank } = event.standings.find(entry => entry.player === player);
        if (rank === 1) eventsWon.push(names.get(id) ?? id);
        if (rank === players.length) losses++;
        const tiedCount = event.standings.filter(entry => entry.rank === rank).length;
        const sharedCash = cashByPlace.slice(rank - 1, rank - 1 + tiedCount)
          .reduce((sum, amount) => sum + amount, 0);
        cash += sharedCash / tiedCount;
      }
      const ties = completed.length - eventsWon.length - losses;
      return { player, score: Math.round(total), eventsWon, losses, ties, cash };
    }).sort((a, b) => b.eventsWon.length - a.eventsWon.length || b.score - a.score);

    for (const [index, entry] of standings.entries()) {
      const previous = standings[index - 1];
      entry.rank = previous?.eventsWon.length === entry.eventsWon.length && previous.score === entry.score
        ? previous.rank : index + 1;
    }

    grid.replaceChildren();
    for (const { player, score, rank, eventsWon, losses, ties, cash } of standings) {
      const card = document.createElement("article");
      card.className = "year-stat" + (completed.length && rank === 1 ? " season-first" : "");
      const winnings = (cash > 0 ? "+" : cash < 0 ? "−" : "") + "$" + Math.abs(cash);
      card.innerHTML =
        '<div class="player">' + (completed.length ? rank + '. ' : '') + player + '</div>' +
        '<div class="total" title="Wins, losses, ties">' + [eventsWon.length, losses, ties].join("-") + '</div>' +
        '<div class="winnings ' + (cash > 0 ? 'positive' : cash < 0 ? 'negative' : '') + '">' +
        winnings + '</div><div class="record">' + winningsLabel + '</div>';
      if (eventsWon.length) {
        const list = document.createElement("ul");
        list.className = "won-events";
        for (const name of eventsWon) {
          const item = document.createElement("li");
          item.textContent = name;
          list.append(item);
        }
        card.append(list);
      }
      const points = document.createElement("div");
      points.className = "record payout-points";
      points.textContent = score + " payout pts";
      card.append(points);
      grid.append(card);
    }
  }

  const seasonPanel = document.querySelector("[data-wrestle-year]");
  if (seasonPanel) {
    const year = seasonPanel.dataset.wrestleYear;
    const currentEvents = document.querySelector("[data-current-events]");
    const archive = document.querySelector("[data-event-archive]");
    const names = new Map();
    const olderCards = new Map();
    if (currentEvents && archive) {
      for (const card of currentEvents.querySelectorAll(".match-card")) {
        const id = card.querySelector("[data-payout-event]")?.dataset.payoutEvent;
        if (!id) continue;
        names.set(id, card.querySelector(".event-title").textContent);
        const [eventYear] = events.get(id)?.years ?? [];
        if (events.get(id)?.years.size === 1 && /^\d{4}$/.test(eventYear) && Number(eventYear) < Number(year)) {
          if (!olderCards.has(eventYear)) olderCards.set(eventYear, []);
          olderCards.get(eventYear).push(card);
        }
      }
      for (const archiveYear of [...olderCards.keys()].sort((a, b) => Number(b) - Number(a))) {
        const existingSeason = archive.querySelector(`[data-archive-year="${archiveYear}"] .matches`);
        if (existingSeason) {
          existingSeason.append(...olderCards.get(archiveYear));
          continue;
        }
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        const cards = document.createElement("div");
        details.dataset.archiveYear = archiveYear;
        summary.textContent = archiveYear + " Season";
        cards.className = "matches";
        cards.append(...olderCards.get(archiveYear));
        details.append(summary, cards);
        const nextSeason = [...archive.children].find(
          season => Number(season.dataset.archiveYear) < Number(archiveYear)
        );
        archive.insertBefore(details, nextSeason ?? null);
      }
    }

    const completedEvents = [...events].filter(([, event]) => event.complete && event.years.size === 1);
    renderSeason(seasonPanel.querySelector(".year-grid"),
      completedEvents.filter(([, event]) => event.years.has(year)), names, "Net winnings");

    for (const season of archive?.querySelectorAll("[data-archive-year]") ?? []) {
      const archiveYear = season.dataset.archiveYear;
      const archivedEvents = new Map(completedEvents.filter(([, event]) => event.years.has(archiveYear)));
      for (const card of season.querySelectorAll("[data-archive-payouts]")) {
        const id = card.id.slice("archive-".length);
        const amounts = card.dataset.archivePayouts.split(" ").map(Number);
        const totals = Object.fromEntries(players.map((player, index) => [player, amounts[index]]));
        names.set(id, card.querySelector(".event-title").textContent);
        archivedEvents.set(id, { totals, standings: rank(totals) });
      }

      const panel = document.createElement("section");
      panel.className = "year-summary";
      const title = document.createElement("h2");
      title.className = "year-title";
      title.id = "season-standings-" + archiveYear;
      title.textContent = "Final Standings";
      panel.setAttribute("aria-labelledby", title.id);
      const grid = document.createElement("div");
      grid.className = "year-grid";
      panel.append(title, grid);
      season.querySelector("summary").after(panel);
      renderSeason(grid, [...archivedEvents], names, "Estimated net winnings");
    }
  }

  window.payoutStandings = { events, matchPayout, eventStatus };
})();
