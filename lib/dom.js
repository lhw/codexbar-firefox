/**
 * Dumb DOM renderers. All wording, ordering, colours and bar widths arrive from
 * lib/model.js; this file only builds elements. No innerHTML, no remote code.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

export function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function append(parent, ...children) {
  for (const child of children) if (child) parent.append(child);
  return parent;
}

function glyph(doc, item) {
  const wrap = el(doc, "span", "provider-glyph");
  if (item.iconUrl) {
    // Local masks avoid cross-origin image restrictions and work offline.
    const icon = el(doc, "span", "provider-icon");
    icon.style.setProperty("--icon", `url("${new URL(item.iconUrl, doc.baseURI).href}")`);
    icon.setAttribute("aria-hidden", "true");
    wrap.append(icon);
    return wrap;
  }
  const initial = String(item.name || "?").trim().charAt(0).toUpperCase() || "?";
  const fallback = el(doc, "span", "provider-letter", initial);
  fallback.style.color = item.accent;
  fallback.style.background = `color-mix(in srgb, ${item.accent}, transparent 82%)`;
  wrap.append(fallback);
  return wrap;
}

function renderWindows(doc, windows, { variant = "web" } = {}) {
  const container = el(doc, "div", "windows");
  if (!windows.length) {
    container.append(el(doc, "p", "muted-line", "No usage windows reported."));
    return container;
  }
  for (const window of windows) {
    const item = el(doc, "div", "window");
    const head = el(doc, "div", "window-head");
    if (variant === "menu") {
      head.append(el(doc, "span", "window-label", window.headline));
      if (window.resetText) {
        const reset = el(doc, "span", "window-time", window.resetText);
        if (window.resetTitle) reset.title = window.resetTitle;
        head.append(reset);
      }
    } else {
      head.append(el(doc, "span", "window-label", window.headline));
      if (window.resetText) {
        const reset = el(doc, "span", "window-time", window.resetText);
        if (window.resetTitle) reset.title = window.resetTitle;
        head.append(reset);
      }
    }

    const track = el(doc, "div", "track");
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", `${window.label} usage`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(Math.round(window.barWidth)));
    const fill = el(doc, "div", "fill");
    fill.style.width = `${window.barWidth}%`;
    track.append(fill);
    item.append(head, track);

    container.append(item);
  }
  return container;
}

function renderMetrics(doc, metrics) {
  const row = el(doc, "div", "metrics");
  for (const metric of metrics) {
    const item = el(doc, "div", metric.incomplete ? "metric incomplete" : "metric");
    item.append(el(doc, "span", "metric-label", metric.label));
    item.append(el(doc, "span", "metric-value", metric.value));
    if (metric.note) item.append(el(doc, "span", "metric-note", metric.note));
    row.append(item);
  }
  return row;
}

export function renderChart(doc, chart) {
  const wrap = el(doc, "div", "chart-wrap");
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 100 36");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", chart.ariaLabel);
  svg.setAttribute("class", "chart");
  const gap = 1;
  const width = 100;
  const barWidth = Math.max((width - gap * (chart.bars.length - 1)) / chart.bars.length, 0.5);
  chart.bars.forEach((bar, index) => {
    const height = Math.max(0, Math.min(36, (bar.height / 100) * 36));
    const rect = doc.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(index * (barWidth + gap)));
    rect.setAttribute("y", String(36 - height));
    rect.setAttribute("width", String(barWidth));
    rect.setAttribute("height", String(height));
    rect.setAttribute("rx", "0.5");
    if (bar.incomplete) rect.setAttribute("class", "incomplete");
    const title = doc.createElementNS(SVG_NS, "title");
    title.textContent = bar.tooltip;
    rect.append(title);
    svg.append(rect);
  });
  wrap.append(svg);
  const caption = el(doc, "div", "chart-caption");
  caption.append(el(doc, "span", "", chart.captionLeft));
  caption.append(el(doc, "span", "", chart.captionRight));
  wrap.append(caption);
  return wrap;
}

function renderModels(doc, models) {
  const wrap = el(doc, "div", "models");
  wrap.append(el(doc, "span", "models-title", "Top models"));
  for (const model of models) {
    const row = el(doc, "div", "model-row");
    row.append(el(doc, "span", "model-name", model.name));
    row.append(el(doc, "span", "model-cost", model.costText));
    row.append(el(doc, "span", "model-tokens", model.tokensText));
    wrap.append(row);
  }
  return wrap;
}

function renderStatus(doc, status) {
  const wrap = el(doc, "div", "status");
  const dot = el(doc, "span", `dot ${status.level}`);
  dot.setAttribute("aria-hidden", "true");
  wrap.append(dot, el(doc, "span", "status-label", status.label));
  return wrap;
}

export function renderAccountCard(doc, account) {
  const card = el(doc, "article", "card account-card");
  card.style.setProperty("--accent", account.accent);
  if (account.active) card.classList.add("active-account");

  const head = el(doc, "div", "card-head");
  const title = el(doc, "div", "provider-title");
  if (account.iconUrl) title.append(glyph(doc, account));
  title.append(el(doc, "span", "provider-name", account.name));
  head.append(title);
  if (account.status) {
    if (account.status.level === "active") head.append(el(doc, "span", "pill active", "active"));
    else {
      const labels = { ok: "ok", warning: "high", critical: "critical" };
      head.append(
        el(doc, "span", `pill ${account.status.level}`, labels[account.status.level] || account.status.level)
      );
    }
  }
  card.append(head);

  const meta = el(doc, "div", "identity");
  for (const part of account.identity) meta.append(el(doc, "span", "", part));
  if (account.updated) meta.append(el(doc, "span", "", account.updated.text));
  if (meta.childElementCount) {
    meta.setAttribute("aria-label", [account.name, account.identity.join(" · "), account.updated?.text].filter(Boolean).join(" · "));
    card.append(meta);
  }

  if (account.paceText) card.append(el(doc, "p", "pace-line", account.paceText));
  if (account.errorText) card.append(el(doc, "p", "error-message", account.errorText));
  append(card, renderWindows(doc, account.windows));
  return card;
}

export function renderProviderCard(doc, card, { variant = "web" } = {}) {
  if (card.kind === "spend-summary") return renderSpendSummary(doc, card);
  if (card.kind === "account") return renderAccountCard(doc, card);

  const article = el(doc, "article", card.pending ? "card pending" : "card");
  article.dataset.providerId = card.id;
  article.style.setProperty("--accent", card.accent);
  if (card.enabled === false) article.classList.add("disabled");
  if (card.errorText) article.classList.add("error");

  const head = el(doc, "div", "card-head");
  const title = el(doc, "div", "provider-title");
  title.append(glyph(doc, card));
  title.append(el(doc, "span", "provider-name", card.name));
  head.append(title);
  if (card.accounts.length && variant !== "menu") {
    head.append(el(doc, "span", "pill ok", `${card.accounts.length} accounts`));
  } else if (card.status) {
    head.append(renderStatus(doc, card.status));
  }
  article.append(head);

  if (card.pending) {
    const lines = el(doc, "div", "pending-lines");
    lines.append(el(doc, "span", "pending-line"), el(doc, "span", "pending-line"));
    article.append(lines);
    return article;
  }

  if (card.identity.length || card.updated) {
    const identity = el(doc, "div", "identity");
    for (const part of card.identity) identity.append(el(doc, "span", "", part));
    if (variant === "menu" && card.updated) {
      const updated = el(doc, "span", "identity-updated", card.updated.text);
      if (card.updated.title) updated.title = card.updated.title;
      identity.append(updated);
    }
    identity.setAttribute(
      "aria-label",
      [card.identity.join(" · "), variant === "menu" ? card.updated?.text : ""].filter(Boolean).join(" · ")
    );
    article.append(identity);
  }

  if (card.errorText) article.append(el(doc, "p", "error-message", card.errorText));

  if (variant === "menu" || !card.accounts.length) {
    article.append(renderWindows(doc, card.windows, { variant }));
  }
  if (variant === "menu" && card.duplicateAccount && card.accountPace) {
    article.append(el(doc, "p", "pace-line", card.accountPace));
  }
  if (card.accounts.length && !(variant === "menu" && card.duplicateAccount)) {
    const accounts = el(doc, "div", "accounts");
    for (const account of card.accounts) accounts.append(renderAccountCard(doc, account));
    article.append(accounts);
    if (card.accountsError) article.append(el(doc, "p", "error-message", card.accountsError));
  }

  if (card.warnings?.length) {
    const warnings = el(doc, "div", "warnings");
    for (const warning of card.warnings) warnings.append(el(doc, "span", "warning-chip", warning.label));
    article.append(warnings);
  }

  if (variant === "menu" || !card.accounts.length) {
    if (card.metrics.length) article.append(renderMetrics(doc, card.metrics));
    if (card.chart) article.append(renderChart(doc, card.chart));
    if (card.models.length) article.append(renderModels(doc, card.models));
  }
  return article;
}

export function renderSpendSummary(doc, card) {
  const article = el(doc, "article", "card spend-summary");
  article.style.setProperty("--accent", card.accent);
  article.append(el(doc, "h3", "provider-name", card.title));
  if (card.metrics.length) article.append(renderMetrics(doc, card.metrics));
  if (card.chart) article.append(renderChart(doc, card.chart));
  if (card.models.length) article.append(renderModels(doc, card.models));
  return article;
}

export function renderGroup(doc, group) {
  const section = el(doc, "section", "group");
  if (group.title) section.append(el(doc, "h2", "group-title", group.title));
  const grid = el(doc, "div", "grid");
  for (const card of group.cards) grid.append(renderProviderCard(doc, card));
  section.append(grid);
  if (group.errorText) section.append(el(doc, "p", "error-message", group.errorText));
  if (group.accountsError) section.append(el(doc, "p", "error-message", group.accountsError));
  return section;
}

/**
 * refs: {version, generated, stale, providers, notice, message}
 */
export function renderDashboard(refs, model, doc = refs.providers.ownerDocument) {
  if (refs.version) refs.version.textContent = model.header.versionText;
  if (refs.generated) {
    refs.generated.textContent = model.header.generatedText;
    refs.generated.title = model.header.generatedTitle || "";
    refs.generated.classList.toggle("stale-text", model.header.stale);
  }
  if (refs.stale) refs.stale.classList.toggle("visible", model.header.stale);
  refs.providers.replaceChildren();
  if (model.empty) {
    refs.providers.append(el(doc, "div", "empty", "No providers are configured."));
    return;
  }
  for (const group of model.groups) refs.providers.append(renderGroup(doc, group));
}

/**
 * refs: {tabs, detail, version, generated, stale}
 */
export function renderPopup(refs, model, doc = refs.tabs.ownerDocument) {
  refs.tabs.replaceChildren();
  const overview = el(doc, "button", "tab overview-tab");
  overview.type = "button";
  overview.dataset.providerId = "overview";
  overview.setAttribute("role", "tab");
  overview.setAttribute("aria-selected", String(model.overview));
  if (model.overview) overview.classList.add("selected");
  const overviewIcon = doc.createElementNS(SVG_NS, "svg");
  overviewIcon.setAttribute("viewBox", "0 0 16 16");
  overviewIcon.setAttribute("aria-hidden", "true");
  for (const [x, y] of [[2, 2], [9, 2], [2, 9], [9, 9]]) {
    const rect = doc.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", x); rect.setAttribute("y", y);
    rect.setAttribute("width", "5"); rect.setAttribute("height", "5");
    rect.setAttribute("rx", "1");
    overviewIcon.append(rect);
  }
  overview.append(overviewIcon, el(doc, "span", "tab-name", "Overview"));
  refs.tabs.append(overview);
  for (const tab of model.tabs) {
    const button = el(doc, "button", "tab");
    button.type = "button";
    button.dataset.providerId = tab.id;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(tab.selected && !model.overview));
    button.title = tab.name;
    button.style.setProperty("--accent", tab.accent);
    if (tab.selected && !model.overview) button.classList.add("selected");
    if (tab.disabled) button.classList.add("disabled");
    if (tab.pending) button.classList.add("pending");
    button.append(glyph(doc, tab));
    button.append(el(doc, "span", "tab-name", tab.name));
    const load = el(doc, "span", "tab-load");
    load.style.width = `${Math.max(8, Math.min(100, tab.usedPercent))}%`;
    if (tab.level === "critical") load.classList.add("critical");
    else if (tab.level === "warning") load.classList.add("warning");
    button.append(load);
    refs.tabs.append(button);
  }

  if (refs.version) refs.version.textContent = model.header.versionText;
  if (refs.generated) {
    refs.generated.textContent = model.header.generatedText;
    refs.generated.title = model.header.generatedTitle || "";
  }
  if (refs.stale) refs.stale.classList.toggle("visible", model.header.stale);

  refs.detail.replaceChildren();
  if (model.overview) {
    if (model.overviewSpend) {
      const summary = el(doc, "section", "overview-spend");
      summary.append(el(doc, "div", "overview-spend-label", "Usage & Spend · 30d"));
      summary.append(el(doc, "strong", "overview-spend-value", model.overviewSpend.value));
      summary.append(el(doc, "div", "overview-spend-detail",
        model.overviewSpend.detail + (model.overviewSpend.incomplete ? " · Incomplete" : "")));
      refs.detail.append(summary);
    }
    for (const card of model.cards) refs.detail.append(renderProviderCard(doc, card, { variant: "menu" }));
    if (!model.cards.length) refs.detail.append(el(doc, "p", "empty-detail", "No providers are configured."));
  } else if (model.card) {
    refs.detail.append(renderProviderCard(doc, model.card, { variant: "menu" }));
  } else {
    refs.detail.append(el(doc, "p", "empty-detail", "No providers are configured."));
  }
}
