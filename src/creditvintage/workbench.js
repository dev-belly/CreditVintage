import { createDemo } from "./workbench-demo.js";

const demoMode = document.documentElement.dataset.mode === "demo";
const readerMode = document.documentElement.dataset.mode === "reader";
const byId = (id) => document.getElementById(id);
const form = byId("review");
const cases = byId("cases");
const actor = byId("actor");
const note = byId("note");
const reference = byId("reference");
const action = byId("action");
const receiptButton = byId("compare-receipt");
const money = new Intl.NumberFormat("en-US");
const formatPD = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const checkpointPattern = /^[a-f0-9]{64}$/u;

const states = {
  queued: "Queued",
  in_review: "In review",
  resolved: "Resolved",
};
const outcomeLabels = { cleared: "Cleared", escalated: "Escalated" };
const actions = {
  queued: ["claim"],
  in_review: ["resolve", "release"],
  resolved: ["reopen"],
};
const actionLabels = {
  claim: "Claim case",
  resolve: "Resolve case",
  release: "Release case",
  reopen: "Reopen case",
};
const eventLabels = {
  claim: "Claimed",
  resolve: "Resolved",
  release: "Released",
  reopen: "Reopened",
};

let workspace;
let selected;
let busy = false;
let stateValid = false;
let pending;
let comparisonRequest;
let comparedSnapshot;
let comparedReceipt;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function status(text, error = false, target = "message") {
  const message = byId(target);
  message.textContent = text;
  message.dataset.error = String(error);
  message.hidden = !text;
}

async function api(path, options) {
  const response = await fetch(new URL("./api/" + path, location.href), { cache: "no-store", ...options });
  const value = await response.json();
  if (!response.ok) {
    const error = new Error(value.error ?? "The workspace could not be reached.");
    error.status = response.status;
    throw error;
  }
  return value;
}

const workspaceApi = demoMode
  ? createDemo(() => {
    byId("intro-copy").textContent = "Review a sample case. Changes last while this page is open.";
  })
  : {
    load: () => api("state"),
    change: (command) => api("change", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(command),
    }),
  };

if (demoMode) {
  byId("mode").textContent = "Interactive demo · Synthetic cases";
  byId("intro-copy").textContent = "Claim a case and record a decision. Changes stay in this browser tab.";
  byId("reset").hidden = false;
  actor.value = "analyst";
}

function amountInDollars(value) {
  const cents = BigInt(value);
  return "$" + money.format(cents / 100n) + "." + String(cents % 100n).padStart(2, "0");
}

function segmentName(value) {
  return value.replaceAll("_", " ");
}

function renderSummary() {
  const counts = { queued: 0, in_review: 0, resolved: 0 };
  for (const row of workspace.cases) counts[row.status] += 1;
  const total = workspace.cases.length;
  for (const name of Object.keys(counts)) byId("count-" + name).textContent = counts[name];
  byId("completion").max = total || 1;
  byId("completion").value = counts.resolved;
  byId("progress-text").textContent = counts.resolved + " of " + total + " cases resolved";
}

function renderQueue() {
  const search = byId("search").value.trim().toLowerCase();
  const filter = byId("filter").value;
  const matching = workspace.cases.filter((row) =>
    (!filter || row.status === filter) &&
    (!search || row.application_id.toLowerCase().includes(search) || segmentName(row.segment).includes(search))
  );
  const current = matching.find((row) => row.application_id === selected?.application_id) ?? matching[0];
  updateSelected(current);

  const list = document.createDocumentFragment();
  for (const row of matching) {
    const item = node("li");
    const button = node("button", undefined, "case-button");
    const tag = node("span", states[row.status], "pill");
    tag.dataset.status = row.status;
    button.type = "button";
    button.setAttribute("aria-pressed", String(row === selected));
    button.setAttribute("aria-controls", "case-panel");
    button.append(
      node("strong", row.application_id), tag, node("small", "#" + row.review_rank + " · " + segmentName(row.segment))
    );
    button.addEventListener("click", () => {
      if (busy) return;
      cases.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      updateSelected(row);
    });
    item.append(button);
    list.append(item);
  }
  cases.replaceChildren(list);
  byId("empty-queue").hidden = matching.length > 0;
  byId("match-count").textContent = matching.length + " of " + workspace.cases.length;
}

function updateSelected(row) {
  const sameCase = selected?.application_id === row?.application_id;
  selected = row;
  if (!sameCase) {
    note.value = "";
    reference.value = "";
    byId("outcome").value = "cleared";
    status("", false, "operation-message");
  }

  byId("case-title").textContent = row?.application_id ?? "Select a case";
  byId("case-state").textContent = row
    ? [row.decision_at, segmentName(row.segment), "Version " + row.version, row.owner && "Reviewer " + row.owner, row.outcome]
        .filter(Boolean).join(" · ")
    : "";
  const tag = byId("case-status");
  tag.hidden = !row;
  tag.textContent = states[row?.status] ?? "";
  tag.dataset.status = row?.status ?? "";
  byId("jump").hidden = !row;

  const details = row ? [
    ["Queue rank", "#" + row.review_rank],
    ["Calibrated PD", formatPD.format(Number(row.calibrated_pd))],
    ["Principal", amountInDollars(row.principal_cents)],
    ["Vintage", row.vintage],
  ] : [];
  const fields = byId("case-facts");
  fields.hidden = !row;
  fields.replaceChildren(...details.map(([label, value]) => {
    const item = node("div");
    item.append(node("dt", label), node("dd", value));
    return item;
  }));

  const previous = sameCase ? action.value : "";
  const available = actions[row?.status] ?? [];
  action.replaceChildren(...available.map((value) => new Option(actionLabels[value], value)));
  if (available.includes(previous)) action.value = previous;
  form.hidden = readerMode || !row;
  const events = row ? workspace.history.filter((event) => event.application_id === row.application_id) : [];
  renderHistory(events);
  renderAction();
}

function renderHistory(events) {
  byId("event-count").textContent = events.length ? events.length + (events.length === 1 ? " action" : " actions") : "";
  byId("empty-history").hidden = events.length > 0;
  byId("empty-history").textContent = selected ? "No recorded actions." : "Select a case to see its history.";
  byId("history").replaceChildren(eventItems(events.toReversed()));
}

function eventItems(events, { showCase = false } = {}) {
  const list = document.createDocumentFragment();
  for (const event of events) {
    const item = node("li");
    const label = eventLabels[event.action] + " by " + event.actor;
    const instant = new Date(event.occurred_at);
    const timestampText = Number.isNaN(instant.getTime())
      ? event.occurred_at : dateTime.format(instant) + " UTC";
    const time = node("time", timestampText);
    time.dateTime = event.occurred_at;
    const timestamp = node("p");
    timestamp.append(time);
    if (showCase) {
      const context = node("p");
      context.append(node("small", "Event " + event.sequence + " · " + event.application_id));
      item.append(context);
    }
    item.append(node("strong", label), timestamp);
    if (event.outcome) item.append(node("p", outcomeLabels[event.outcome]));
    if (event.note) item.append(node("p", event.note));
    if (event.evidence) item.append(node("small", "Evidence · " + event.evidence));
    list.append(item);
  }
  return list;
}

function showVerification(filename, digest) {
  byId("evidence-command").textContent = "creditvintage verify-reviews " + filename + " --expected-sha256 " + digest;
  byId("evidence-verification").hidden = false;
}

function renderComparison({ baseline, current, added_events, changed_cases, new_actions = [], receipt }) {
  const changed = changed_cases.length;
  byId("compare-summary").textContent = added_events === 0
    ? "No new actions."
    : `${added_events} new ${added_events === 1 ? "action" : "actions"} across ${changed} ${changed === 1 ? "case" : "cases"}.`;
  byId("compare-counts").replaceChildren(...Object.entries(states).map(([key, label]) => {
    const total = node("div");
    total.append(node("dt", label), node("dd", baseline.counts[key] + " → " + current.counts[key]));
    return total;
  }));
  const rows = document.createDocumentFragment();
  for (const { application_id, before, after } of changed_cases) {
    const row = node("tr");
    const identity = node("th", application_id);
    identity.scope = "row";
    row.append(identity);
    for (const value of [before, after]) {
      const outcome = outcomeLabels[value.outcome];
      row.append(node("td", [states[value.status], outcome, "v" + value.version].filter(Boolean).join(" · ")));
    }
    rows.append(row);
  }
  byId("compare-rows").replaceChildren(rows);
  byId("compare-cases").hidden = changed === 0;
  byId("compare-events").replaceChildren(eventItems(new_actions, { showCase: true }));
  byId("compare-actions").hidden = new_actions.length === 0;
  byId("compare-baseline-label").textContent = baseline.checkpoint_matched
    ? "Baseline · checkpoint matched" : "Baseline · internal replay";
  byId("compare-baseline-digest").textContent = baseline.bundle_sha256;
  const currentLabel = readerMode
    ? (current.checkpoint_matched ? "Later delivery · checkpoint matched" : "Later delivery · internal replay")
    : "Current snapshot";
  byId("compare-current-label").textContent = currentLabel + " · through event " + current.events;
  byId("compare-current-digest").textContent = current.bundle_sha256;
  if (!demoMode && !readerMode) {
    comparedSnapshot = current;
    byId("compare-download").hidden = false;
  }
  comparedReceipt = receipt;
  if (receiptButton) receiptButton.hidden = !receipt;
  byId("compare-result").hidden = false;
}

function clearComparison() {
  byId("compare-result").hidden = true;
  comparedSnapshot = undefined;
  comparedReceipt = undefined;
  if (receiptButton) receiptButton.hidden = true;
}

function invalidateComparison() {
  if (byId("compare-result").hidden && !comparisonRequest) return;
  comparisonRequest?.abort();
  clearComparison();
  status("Workspace changed. Compare again for the latest snapshot.", false, "compare-message");
}

function renderEvidence() {
  if (!demoMode) {
    byId("evidence-title").textContent = "Export the review evidence";
    byId("evidence-description").textContent = "Download one snapshot of the saved queue, review actions and current status.";
    byId("workspace-download").hidden = false;
    byId("workspace-reader").hidden = false;
    byId("compare-form").hidden = false;
    byId("delivery-comparison").hidden = false;
  } else {
    const example = workspace.example;
    if (!example || !checkpointPattern.test(example.bundle_sha256) || !Array.isArray(example.history)) return;
    byId("evidence-title").textContent = "Replay a completed case";
    byId("evidence-description").textContent = `${example.application_id} · ${example.history.length} recorded actions · ${example.counts.resolved} of ${workspace.cases.length} cases resolved in the example`;
    byId("example-events").replaceChildren(eventItems(example.history));
    byId("example-history").hidden = false;
    const download = byId("example-download");
    const filename = "creditvintage-" + example.bundle_sha256 + ".zip";
    download.href = new URL(filename, location.href);
    download.download = filename;
    download.hidden = false;
    const practice = byId("practice-case");
    const url = new URL(location.href);
    url.searchParams.set("case", example.application_id);
    url.hash = "case-panel";
    practice.href = url;
    practice.hidden = false;
    showVerification(filename, example.bundle_sha256);
    const comparison = example.comparison;
    if (comparison?.current?.bundle_sha256 === example.bundle_sha256 &&
        checkpointPattern.test(comparison.baseline?.bundle_sha256 ?? "")) {
      const baseline = byId("baseline-download");
      baseline.download = "creditvintage-" + comparison.baseline.bundle_sha256 + ".zip";
      baseline.href = new URL(baseline.download, location.href);
      byId("compare-example").hidden = false;
      renderComparison(comparison);
      byId("delivery-comparison").hidden = false;
    }
  }
  byId("evidence").hidden = false;
}

function renderAction() {
  const needsReason = action.value && action.value !== "claim";
  const resolving = action.value === "resolve";
  byId("reason-field").hidden = !needsReason;
  byId("evidence-field").hidden = !resolving;
  byId("outcome-field").hidden = !resolving;
  note.required = Boolean(needsReason);
  reference.required = resolving;
  byId("review-fields").disabled = busy || !stateValid || !selected;
  byId("submit").disabled = busy || !action.value;
}

function setBusy(value) {
  busy = value;
  for (const id of ["search", "filter"]) byId(id).disabled = busy || !workspace;
  byId("reload").disabled = busy;
  byId("reset").disabled = busy || !workspace;
  cases.setAttribute("aria-busy", String(busy));
  renderAction();
}

async function refresh({ revealSelected = false, requestedCase = null } = {}) {
  stateValid = false;
  const updated = await workspaceApi.load();
  if (!demoMode && workspace && (
    workspace.events !== updated.events ||
    workspace.source.analysis_sha256 !== updated.source.analysis_sha256 ||
    workspace.source.queue_sha256 !== updated.source.queue_sha256
  )) {
    invalidateComparison();
  }
  workspace = updated;
  stateValid = true;
  const linked = requestedCase === null ? null : workspace.cases.find((row) => row.application_id === requestedCase);
  if (linked) selected = linked;
  const current = workspace.cases.find(({ application_id }) => application_id === selected?.application_id);
  const filter = byId("filter");
  if (revealSelected && filter.value && current?.status !== filter.value) filter.value = "";
  renderSummary();
  renderQueue();
  renderEvidence();
  return linked;
}

async function reload(firstLoad = false) {
  if (busy) return;
  setBusy(true);
  try {
    const requestedCase = firstLoad && demoMode ? new URL(location.href).searchParams.get("case") : null;
    const linked = await refresh({ requestedCase });
    if (requestedCase !== null && !linked) status("That sample case is unavailable. Choose a case from the queue.", true);
    else status(firstLoad ? "" : "Workspace refreshed.");
    if (linked && location.hash === "#case-panel") byId("case-panel").focus();
  } catch (error) {
    status(error.message, true);
  } finally {
    setBusy(false);
  }
}

byId("search").addEventListener("input", renderQueue);
byId("filter").addEventListener("change", renderQueue);
action.addEventListener("change", renderAction);
byId("reload").addEventListener("click", () => void reload());
for (const id of ["baseline-zip", "baseline-checkpoint", "later-zip", "later-checkpoint"]) {
  byId(id)?.addEventListener("input", () => {
    clearComparison();
    status("", false, "compare-message");
  });
}
byId("compare-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const fields = byId("compare-fields");
  const zip = byId("baseline-zip").files[0];
  const laterZip = readerMode ? byId("later-zip").files[0] : undefined;
  if (demoMode || fields.disabled || !zip || (readerMode && !laterZip)) return;
  clearComparison();
  const checkpoint = byId("baseline-checkpoint").value.trim().toLowerCase();
  if (checkpoint && !checkpointPattern.test(checkpoint)) {
    status("Enter the 64-character SHA-256 checkpoint from your earlier delivery.", true, "compare-message");
    return;
  }
  const headers = {};
  if (checkpoint) headers["X-CreditVintage-Baseline-Checkpoint"] = checkpoint;
  let path = "compare";
  let body = zip;
  if (readerMode) {
    const laterCheckpoint = byId("later-checkpoint").value.trim().toLowerCase();
    if (laterCheckpoint && !checkpointPattern.test(laterCheckpoint)) {
      status("Enter the 64-character SHA-256 checkpoint from your later delivery.", true, "compare-message");
      return;
    }
    if (laterCheckpoint) headers["X-CreditVintage-Current-Checkpoint"] = laterCheckpoint;
    path = "compare-deliveries";
    body = new FormData();
    body.set("baseline", zip);
    body.set("current", laterZip);
  } else {
    headers["Content-Type"] = "application/zip";
  }
  const request = new AbortController();
  comparisonRequest = request;
  fields.disabled = true;
  status("Comparing deliveries…", false, "compare-message");
  try {
    const result = await api(path, { method: "POST", headers, body, signal: request.signal });
    if (request.signal.aborted) return;
    renderComparison(result);
    status("", false, "compare-message");
  } catch (error) {
    if (!request.signal.aborted) status(error.message, true, "compare-message");
  } finally {
    comparisonRequest = undefined;
    fields.disabled = false;
  }
});
function downloadFile(blob, filename) {
  const link = node("a");
  const href = URL.createObjectURL(blob);
  link.href = href;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

async function downloadEvidence(button, snapshot) {
  button.disabled = true;
  status("Preparing evidence…", false, "evidence-message");
  try {
    const url = new URL("./api/evidence", location.href);
    if (snapshot) {
      url.searchParams.set("through_event", snapshot.events);
      url.searchParams.set("expected_sha256", snapshot.bundle_sha256);
    }
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "Could not prepare the evidence.");
    const digest = response.headers.get("X-CreditVintage-Checkpoint");
    if (!checkpointPattern.test(digest ?? "")) throw new Error("The evidence checkpoint is missing.");
    if (snapshot && digest !== snapshot.bundle_sha256) throw new Error("The downloaded snapshot differs from the comparison.");
    const filename = "creditvintage-" + digest.slice(0, 12) + ".zip";
    downloadFile(await response.blob(), filename);
    showVerification(filename, digest);
    status("Download started. The replay command records this snapshot’s checkpoint.", false, "evidence-message");
  } catch (error) {
    status(error.message, true, "evidence-message");
  } finally {
    button.disabled = false;
  }
}
byId("workspace-download").addEventListener("click", (event) => void downloadEvidence(event.currentTarget));
byId("compare-download").addEventListener("click", (event) => {
  if (comparedSnapshot) void downloadEvidence(event.currentTarget, comparedSnapshot);
});
receiptButton?.addEventListener("click", () => {
  if (!comparedReceipt) return;
  const baseline = comparedReceipt.baseline.bundle_sha256.slice(0, 12);
  const current = comparedReceipt.current.bundle_sha256.slice(0, 12);
  const json = JSON.stringify(comparedReceipt, null, 2) + "\n";
  downloadFile(new Blob([json], { type: "application/json" }), `creditvintage-${baseline}-${current}-comparison.json`);
});
byId("reset").addEventListener("click", async () => {
  if (busy || !window.confirm("Clear this tab's sample review history?")) return;
  setBusy(true);
  try {
    workspaceApi.reset();
    byId("search").value = "";
    byId("filter").value = "";
    updateSelected(undefined);
    await refresh();
    status("Demo reset.");
  } catch (error) {
    status(error.message, true);
  } finally {
    setBusy(false);
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || !stateValid || !selected || !action.value) return;
  const command = {
    application_id: selected.application_id,
    action: action.value,
    actor: actor.value.trim(),
    expected_version: selected.version,
    note: action.value === "claim" ? "" : note.value.trim(),
    evidence: action.value === "resolve" ? reference.value.trim() : "",
    outcome: action.value === "resolve" ? byId("outcome").value : "",
  };
  if (!command.actor || (command.action !== "claim" && !command.note) || (command.action === "resolve" && !command.evidence)) {
    status("Fill in the reviewer and all required details.", true, "operation-message");
    return;
  }

  const key = JSON.stringify(command);
  if (pending?.key !== key) pending = { key, request_id: crypto.randomUUID() };
  let saved = false;
  setBusy(true);
  try {
    await workspaceApi.change({ ...command, request_id: pending.request_id });
    saved = true;
    pending = undefined;
    if (!demoMode) invalidateComparison();
    note.value = "";
    reference.value = "";
    await refresh({ revealSelected: true });
    status("Review saved.", false, "operation-message");
  } catch (error) {
    if (saved) {
      status("Review saved. Refresh the workspace to see the updated case.", true, "operation-message");
    } else if (error.status === 409) {
      try {
        await refresh({ revealSelected: true });
        status("The case changed. Review the updated case and try again.", true, "operation-message");
      } catch {
        status("The case changed. Refresh the workspace to see the current version.", true, "operation-message");
      }
    } else {
      status(error.message, true, "operation-message");
    }
  } finally {
    setBusy(false);
  }
});

function clearReader() {
  workspace = undefined;
  selected = undefined;
  delete document.documentElement.dataset.replayed;
  byId("reader-receipt").hidden = true;
  status("", false, "reader-message");
}

function startReader() {
  document.title = "Review evidence · CreditVintage";
  byId("mode").textContent = "Local evidence reader";
  byId("page-title").textContent = "Review evidence";
  byId("intro-copy").textContent = "Inspect the queue in a received ZIP or compare two deliveries.";
  byId("reader").hidden = false;
  byId("evidence-title").textContent = "Compare two ZIPs";
  byId("evidence").hidden = false;
  byId("delivery-comparison").hidden = false;
  byId("compare-toggle").textContent = "Choose deliveries";
  byId("compare-form").hidden = false;
  byId("compare-submit").textContent = "Compare ZIPs";
  byId("later-zip-field").hidden = false;
  byId("later-checkpoint-field").hidden = false;
  byId("later-zip").disabled = false;
  byId("later-checkpoint").disabled = false;
  const input = byId("reader-zip");
  const checkpointInput = byId("reader-checkpoint");
  const fields = byId("reader-fields");
  input.addEventListener("change", clearReader);
  checkpointInput.addEventListener("input", clearReader);
  byId("reader-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const zip = input.files[0];
    if (fields.disabled || !zip) return;
    clearReader();
    const checkpoint = checkpointInput.value.trim().toLowerCase();
    if (checkpoint && !checkpointPattern.test(checkpoint)) {
      status("Enter the 64-character SHA-256 checkpoint for this delivery.", true, "reader-message");
      return;
    }
    const headers = { "Content-Type": "application/zip" };
    if (checkpoint) headers["X-CreditVintage-Checkpoint"] = checkpoint;
    fields.disabled = true;
    setBusy(true);
    status("Verifying delivery…", false, "reader-message");
    try {
      const snapshot = await api("replay", { method: "POST", headers, body: zip });
      workspace = snapshot;
      const lastAction = snapshot.history.at(-1);
      if (lastAction) selected = snapshot.cases.find((row) => row.application_id === lastAction.application_id);
      byId("search").value = "";
      byId("filter").value = "";
      renderSummary();
      renderQueue();
      byId("reader-source").textContent = snapshot.source.data_kind === "synthetic" ? "Synthetic" : "User supplied";
      byId("reader-events").textContent = snapshot.events;
      byId("reader-digest").textContent = snapshot.bundle_sha256;
      byId("reader-receipt").hidden = false;
      document.documentElement.dataset.replayed = "true";
      status(snapshot.checkpoint_matched ? "Saved checkpoint matched." : "Internal replay verified.", false, "reader-message");
    } catch (error) {
      clearReader();
      status(error.message, true, "reader-message");
    } finally {
      setBusy(false);
      fields.disabled = false;
    }
  });
}

if (readerMode) startReader();
else void reload(true);
