(() => {
  "use strict";

  const DATA_URL = "data/themes.json";
  const BOOKMARK_KEY = "qianlu-theme-bookmarks-v1";
  const VALID_VIEWS = new Set(["home", "library", "chain", "events", "bookmarks"]);
  const VIEW_TITLES = {
    home: "潜庐 · 题材库",
    library: "题材库 · 潜庐",
    chain: "产业链 · 潜庐题材库",
    events: "催化时间轴 · 潜庐题材库",
    bookmarks: "收藏 · 潜庐题材库",
  };

  const state = {
    data: null,
    view: "home",
    category: "all",
    query: "",
    sort: "heat",
    libraryLayout: loadLibraryLayout(),
    chainTheme: "",
    bookmarks: loadBookmarks(),
    installPrompt: null,
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const els = {};

  function cacheElements() {
    [
      "mainContent",
      "globalSearch",
      "networkText",
      "offlineChip",
      "installBtn",
      "aboutBtn",
      "footerAboutBtn",
      "publicEventDate",
      "historyMeta",
      "heroStory",
      "heroKicker",
      "heroTitle",
      "heroSummary",
      "heroTags",
      "homeStats",
      "freshSignals",
      "pulseList",
      "categoryMosaic",
      "librarySearchWrap",
      "libraryCount",
      "categoryFilters",
      "activeFilterText",
      "sortSelect",
      "themeMindmap",
      "themeGrid",
      "libraryEmpty",
      "clearSearchBtn",
      "chainPicker",
      "chainStage",
      "chainDirectory",
      "eventTimeline",
      "bookmarkGrid",
      "bookmarkCount",
      "bookmarkEmpty",
      "bookmarkRailBadge",
      "detailSheet",
      "detailContent",
      "aboutModal",
      "installModal",
      "installIntro",
      "installSteps",
      "nativeInstallBtn",
      "aboutIntro",
      "sourceList",
      "projectAudit",
      "loading",
      "toast",
    ].forEach((id) => {
      els[id] = document.getElementById(id);
    });
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function safeUrl(value) {
    try {
      const url = new URL(String(value));
      return url.protocol === "https:" ? url.href : "#";
    } catch {
      return "#";
    }
  }

  function loadBookmarks() {
    try {
      const parsed = JSON.parse(localStorage.getItem(BOOKMARK_KEY) || "[]");
      return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch {
      return new Set();
    }
  }

  function loadLibraryLayout() {
    try {
      return localStorage.getItem("qianlu-theme-layout") === "cards" ? "cards" : "mindmap";
    } catch {
      return "mindmap";
    }
  }

  function saveLibraryLayout(layout) {
    try {
      localStorage.setItem("qianlu-theme-layout", layout);
    } catch {
      // Layout preference is optional.
    }
  }

  function saveBookmarks() {
    try {
      localStorage.setItem(BOOKMARK_KEY, JSON.stringify([...state.bookmarks]));
    } catch {
      toast("浏览器未允许保存收藏");
    }
  }

  function normalize(value) {
    return String(value || "")
      .toLocaleLowerCase("zh-CN")
      .replace(/\s+/g, "");
  }

  function formatShortDate(value) {
    if (!value) return "--";
    const parts = String(value).split("-");
    return parts.length === 3 ? `${parts[1]}.${parts[2]}` : value;
  }

  function formatFullDate(value) {
    if (!value) return "--";
    return String(value).replaceAll("-", ".");
  }

  function weekday(value) {
    const date = new Date(`${value}T12:00:00+08:00`);
    if (Number.isNaN(date.getTime())) return "";
    return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][date.getDay()];
  }

  function themeById(id) {
    return state.data?.themes.find((theme) => theme.id === id) || null;
  }

  function categoryById(id) {
    return state.data?.categories.find((category) => category.id === id) || null;
  }

  function relevantThemeNames(event) {
    return (event.themes || [])
      .map((id) => themeById(id)?.name)
      .filter(Boolean);
  }

  function themeSearchText(theme) {
    return normalize([
      theme.name,
      theme.summary,
      ...(theme.aliases || []),
      ...(theme.tags || []),
      ...(theme.watch || []),
      ...(theme.stocks || []).flatMap((stock) => [
        stock.name,
        stock.code,
        stock.primaryTheme,
        stock.latestReason,
      ]),
      ...(theme.coreStocks || []).flatMap((stock) => [
        stock.name,
        stock.code,
        stock.chainPath,
        stock.evidence,
      ]),
      ...(theme.events || []).flatMap((event) => [event.title, event.summary, event.author]),
    ].join(" "));
  }

  function filteredThemes() {
    if (!state.data) return [];
    const needle = normalize(state.query);
    const result = state.data.themes.filter((theme) => {
      if (state.category !== "all" && theme.category !== state.category) return false;
      if (!needle) return true;
      return themeSearchText(theme).includes(needle);
    });

    return result.sort((a, b) => {
      if (state.sort === "fresh") {
        return String(b.freshness).localeCompare(String(a.freshness)) ||
          b.metrics.heat - a.metrics.heat;
      }
      if (state.sort === "events") {
        return b.eventCount - a.eventCount ||
          String(b.freshness).localeCompare(String(a.freshness));
      }
      if (state.sort === "name") {
        return a.name.localeCompare(b.name, "zh-CN");
      }
      return b.metrics.heat - a.metrics.heat ||
        b.metrics.recent30Appearances - a.metrics.recent30Appearances;
    });
  }

  function render() {
    if (!state.data) return;
    renderHome();
    renderLibrarySearch();
    renderLibrary();
    renderChain();
    renderEvents();
    renderBookmarks();
    updateBookmarkChrome();
    updateSearchInputs();
  }

  function renderHome() {
    const { meta, themes, events, stocks, categories } = state.data;
    els.publicEventDate.textContent = formatFullDate(meta.publicEventDate);
    els.historyMeta.textContent =
      `历史样本 ${formatShortDate(meta.historyStart)}—${formatShortDate(meta.historyEnd)}`;

    const latestEvent = events[0];
    const latestTheme = latestEvent ? themeById(latestEvent.themes[0]) : themes[0];
    if (latestEvent && latestTheme) {
      els.heroKicker.textContent = `${formatShortDate(latestEvent.date)} · ${latestTheme.name}`;
      els.heroTitle.textContent = latestEvent.title;
      els.heroSummary.textContent = latestEvent.summary;
      els.heroTags.innerHTML = [
        ...(latestTheme.tags || []).slice(0, 2),
        ...(latestEvent.stocks || []).slice(0, 3),
      ].map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("");
      els.heroStory.dataset.theme = latestTheme.id;
    }

    const featuredCount = themes.filter((theme) => theme.featured).length;
    const stats = [
      { label: "题材条目", value: themes.length, sub: "编辑分类" },
      { label: "关联标的", value: stocks.length, sub: "核心候选 + 盘面样本" },
      { label: "公开催化", value: events.length, sub: "标题级核验" },
      { label: "重点题材", value: featuredCount, sub: "持续跟踪" },
    ];
    els.homeStats.innerHTML = stats.map((stat) => `
      <div class="stat-card">
        <i aria-hidden="true"></i>
        <div>
          <span>${escapeHtml(stat.label)} · ${escapeHtml(stat.sub)}</span>
          <strong>${escapeHtml(stat.value)}</strong>
        </div>
      </div>
    `).join("");

    els.freshSignals.innerHTML = events.slice(0, 6).map((event) => {
      const theme = themeById(event.themes[0]);
      return `
        <button class="signal-card" type="button" data-theme="${escapeHtml(theme?.id || "")}">
          <span class="signal-top">
            <span class="signal-date"><i></i>${escapeHtml(formatFullDate(event.date))}</span>
            <span class="source-mini">韭研公开页</span>
          </span>
          <h3>${escapeHtml(event.title)}</h3>
          <p>${escapeHtml(event.summary)}</p>
          <span class="signal-theme">${escapeHtml(theme?.name || "相关题材")}</span>
        </button>
      `;
    }).join("");

    const pulseThemes = [...themes]
      .sort((a, b) => b.metrics.heat - a.metrics.heat)
      .slice(0, 8);
    els.pulseList.innerHTML = pulseThemes.map((theme, index) => {
      const series = theme.metrics.series || [];
      const peak = Math.max(1, ...series.map((point) => point.count));
      const bars = series.length
        ? series.map((point) => {
          const height = Math.max(2, Math.round((point.count / peak) * 22));
          return `<i style="height:${height}px" title="${escapeHtml(point.week)}：${point.count}"></i>`;
        }).join("")
        : '<i style="height:3px"></i><i style="height:2px"></i><i style="height:2px"></i>';
      return `
        <button class="pulse-row" type="button" data-theme="${escapeHtml(theme.id)}">
          <span class="pulse-rank">${String(index + 1).padStart(2, "0")}</span>
          <span class="pulse-title">
            <strong>${escapeHtml(theme.name)}</strong>
            <span>${escapeHtml(categoryById(theme.category)?.name || "")} · ${theme.metrics.uniqueStocks} 只样本</span>
          </span>
          <span class="pulse-bars" aria-hidden="true">${bars}</span>
          <span class="heat-meter" style="--heat:${theme.metrics.heat}">
            <span></span><b>${theme.metrics.heat}</b>
          </span>
          <span class="pulse-data">${theme.metrics.recent30Appearances} 次近30日</span>
        </button>
      `;
    }).join("");

    const mosaicCategories = categories.filter((category) => category.id !== "all").slice(0, 8);
    els.categoryMosaic.innerHTML = mosaicCategories.map((category) => {
      const representative = themes
        .filter((theme) => theme.category === category.id)
        .sort((a, b) => b.metrics.heat - a.metrics.heat)
        .slice(0, 3)
        .map((theme) => theme.name)
        .join(" / ");
      return `
        <button class="category-tile" type="button" data-category="${escapeHtml(category.id)}">
          <span>${String(category.count).padStart(2, "0")} THEMES</span>
          <strong>${escapeHtml(category.name)}</strong>
          <small>${escapeHtml(representative)}</small>
        </button>
      `;
    }).join("");
  }

  function renderLibrarySearch() {
    if (!els.librarySearchWrap) return;
    els.librarySearchWrap.innerHTML = `
      <label class="inline-search">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="6.4"></circle><path d="m16 16 5 5"></path>
        </svg>
        <input id="librarySearch" type="search" inputmode="search" autocomplete="off"
          value="${escapeHtml(state.query)}" placeholder="搜索涨停原因、题材、股票代码…">
        <span id="inlineSearchCount"></span>
      </label>
    `;
    const input = $("#librarySearch");
    input.addEventListener("input", (event) => {
      state.query = event.target.value.trim();
      renderLibrary();
      updateSearchInputs("library");
    });
  }

  function renderLibrary() {
    if (!els.categoryFilters) return;
    els.categoryFilters.innerHTML = state.data.categories.map((category) => `
      <button class="filter-chip ${state.category === category.id ? "is-active" : ""}"
        type="button" data-category="${escapeHtml(category.id)}">
        ${escapeHtml(category.name)} <small>${category.count}</small>
      </button>
    `).join("");

    const themes = filteredThemes();
    const category = categoryById(state.category);
    els.libraryCount.textContent = themes.length;
    els.activeFilterText.textContent = [
      category?.name || "全部题材",
      state.query ? `“${state.query}”` : "",
    ].filter(Boolean).join(" · ");
    els.libraryEmpty.hidden = themes.length > 0;
    const showMindmap = state.libraryLayout === "mindmap";
    els.themeMindmap.hidden = themes.length === 0 || !showMindmap;
    els.themeGrid.hidden = themes.length === 0 || showMindmap;
    els.themeGrid.innerHTML = themes.map((theme) => themeCardTemplate(theme)).join("");
    els.themeMindmap.innerHTML = themes.length ? mindmapTemplate(themes) : "";
    $$("[data-layout]").forEach((button) => {
      const active = button.dataset.layout === state.libraryLayout;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    const inlineCount = $("#inlineSearchCount");
    if (inlineCount) inlineCount.textContent = `${themes.length} 条`;
  }

  function mindmapTemplate(themes) {
    const category = categoryById(state.category);
    const rootMode = state.category === "all" && !state.query;
    const rootTitle = rootMode ? "题材库" : state.query ? "搜索结果" : category?.name || "题材库";
    const rootSub = rootMode
      ? `${themes.length} 个题材 · ${state.data.categories.length - 1} 个方向`
      : `${themes.length} 个匹配题材`;
    const accents = ["var(--accent)", "var(--jade)", "var(--gold)", "#617ed1", "#b2657d", "#4f8b76"];
    const categories = state.data.categories
      .filter((item) => item.id !== "all")
      .map((item, index) => ({
        id: item.id,
        name: item.name,
        count: item.count,
        meta: themes
          .filter((theme) => theme.category === item.id)
          .slice(0, 2)
          .map((theme) => theme.name)
          .join(" · "),
        index,
      }))
      .filter((item) => rootMode || item.id === state.category);
    const leaves = rootMode
      ? categories.map((item) => ({
        key: `category-${item.id}`,
        kind: "category",
        attribute: `data-category="${escapeHtml(item.id)}"`,
        name: item.name,
        meta: item.meta || "查看题材",
        value: item.count,
        valueLabel: "题材",
        accent: accents[item.index % accents.length],
      }))
      : themes.map((theme, index) => ({
        key: `theme-${theme.id}`,
        kind: "theme",
        attribute: `data-theme="${escapeHtml(theme.id)}"`,
        name: theme.name,
        meta: `${theme.metrics.coreCandidates || 0} 核心候选 · ${theme.metrics.uniqueStocks} 盘面样本`,
        value: theme.metrics.heat,
        valueLabel: "热度",
        accent: accents[index % accents.length],
      }));
    return `
      <div class="mind-tree">
        <div class="mind-focus">
          <span class="mind-focus-orbit" aria-hidden="true"><i></i><i></i></span>
          <span class="mind-focus-copy">
            <strong>${escapeHtml(rootTitle)}</strong>
            <small>${escapeHtml(rootSub)}</small>
          </span>
          ${rootMode ? "" : `<button type="button" data-category="all">全部</button>`}
        </div>
        <div class="mind-trunk" aria-hidden="true"></div>
        <div class="mind-leaf-list">
          ${leaves.map((leaf) => `
            <button class="mind-leaf is-${leaf.kind}" type="button"
              ${leaf.attribute} style="--node-accent:${leaf.accent}">
              <span class="mind-leaf-dot" aria-hidden="true"></span>
              <span class="mind-leaf-copy">
                <strong>${escapeHtml(leaf.name)}</strong>
                <small>${escapeHtml(leaf.meta)}</small>
              </span>
              <span class="mind-leaf-value"><b>${leaf.value}</b><small>${leaf.valueLabel}</small></span>
              <span class="mind-leaf-arrow" aria-hidden="true">›</span>
            </button>
          `).join("")}
        </div>
      </div>
    `;
  }

  function themeCardTemplate(theme) {
    const category = categoryById(theme.category);
    const tags = [...(theme.tags || []), ...(theme.aliases || []).slice(0, 1)];
    return `
      <button class="theme-card" type="button" data-theme="${escapeHtml(theme.id)}">
        <span class="card-topline">
          <span class="category-label">${escapeHtml(category?.name || "题材")}</span>
          <span class="freshness">${theme.freshness ? formatShortDate(theme.freshness) : "样本"}</span>
        </span>
        <h3>${escapeHtml(theme.name)}</h3>
        <p>${escapeHtml(theme.summary)}</p>
        <span class="card-tags">
          ${tags.slice(0, 3).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}
        </span>
        <span class="card-footer">
          <span class="card-metrics">
            <span><b>${theme.metrics.uniqueStocks}</b>标的</span>
            <span><b>${theme.eventCount}</b>催化</span>
            <span><b>${theme.metrics.heat}</b>热度</span>
          </span>
          <span class="card-arrow">↗</span>
        </span>
      </button>
    `;
  }

  function renderChain() {
    const chainThemes = state.data.themes
      .filter((theme) => theme.chain?.length)
      .sort((a, b) => b.metrics.heat - a.metrics.heat);
    if (!state.chainTheme || !chainThemes.some((theme) => theme.id === state.chainTheme)) {
      state.chainTheme = chainThemes[0]?.id || "";
    }
    els.chainPicker.innerHTML = chainThemes.map((theme) => `
      <button type="button" data-chain-theme="${escapeHtml(theme.id)}"
        class="${state.chainTheme === theme.id ? "is-active" : ""}">
        ${escapeHtml(theme.name)}
      </button>
    `).join("");

    const selected = themeById(state.chainTheme);
    if (!selected) {
      els.chainStage.innerHTML = '<div class="no-data">暂无产业链数据</div>';
    } else {
      els.chainStage.innerHTML = `
        <div class="chain-stage-head">
          <div>
            <p class="eyebrow">SELECTED CHAIN</p>
            <h2>${escapeHtml(selected.name)}</h2>
            <p>${escapeHtml(selected.summary)}</p>
          </div>
          <button type="button" data-theme="${escapeHtml(selected.id)}">打开题材卡 ↗</button>
        </div>
        ${selected.chain.map((stage, index) => `
          <div class="chain-column">
            <span>STAGE ${String(index + 1).padStart(2, "0")}</span>
            <h3>${escapeHtml(stage.stage)}</h3>
            <div class="chain-items">
              ${stage.items.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
            </div>
            ${index < selected.chain.length - 1 ? '<i class="chain-connector" aria-hidden="true">→</i>' : ""}
          </div>
        `).join("")}
      `;
    }

    els.chainDirectory.innerHTML = chainThemes.map((theme) => {
      const middle = theme.chain[1]?.items || theme.chain[0]?.items || [];
      return `
        <button class="chain-row" type="button" data-theme="${escapeHtml(theme.id)}">
          <strong>${escapeHtml(theme.name)}</strong>
          <span>${escapeHtml(middle.join(" · "))}</span>
          <i>↗</i>
        </button>
      `;
    }).join("");
  }

  function renderEvents() {
    const groups = new Map();
    state.data.events.forEach((event) => {
      if (!groups.has(event.date)) groups.set(event.date, []);
      groups.get(event.date).push(event);
    });
    els.eventTimeline.innerHTML = [...groups.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([day, events]) => `
        <section class="event-group">
          <div class="event-date">
            <strong>${escapeHtml(formatShortDate(day))}</strong>
            <span>${escapeHtml(weekday(day))}</span>
          </div>
          ${events.map((event) => eventTemplate(event)).join("")}
        </section>
      `).join("");
  }

  function eventTemplate(event) {
    const names = relevantThemeNames(event);
    return `
      <a class="event-card" href="${escapeHtml(safeUrl(event.url))}" target="_blank" rel="noopener noreferrer">
        <header>
          <span class="event-theme">${escapeHtml(names.join(" / ") || "公开线索")}</span>
          <span class="event-author">${escapeHtml(event.author || event.source)}</span>
        </header>
        <h3>${escapeHtml(event.title)}</h3>
        <p>${escapeHtml(event.summary)}</p>
        <span class="event-foot">
          <span class="event-stocks">
            ${(event.stocks || []).slice(0, 6).map((stock) => `<span>${escapeHtml(stock)}</span>`).join("")}
          </span>
          <span class="event-open">查看公开来源 ↗</span>
        </span>
      </a>
    `;
  }

  function renderBookmarks() {
    const themes = state.data.themes.filter((theme) => state.bookmarks.has(theme.id));
    els.bookmarkCount.textContent = themes.length;
    els.bookmarkGrid.hidden = themes.length === 0;
    els.bookmarkEmpty.hidden = themes.length > 0;
    els.bookmarkGrid.innerHTML = themes.map((theme) => themeCardTemplate(theme)).join("");
  }

  function updateBookmarkChrome() {
    const count = state.bookmarks.size;
    els.bookmarkRailBadge.hidden = count === 0;
    els.bookmarkRailBadge.textContent = String(count);
  }

  function updateSearchInputs(source = "") {
    if (els.globalSearch && source !== "global") {
      els.globalSearch.value = state.query;
    }
    const inline = $("#librarySearch");
    if (inline && source !== "library") {
      inline.value = state.query;
    }
  }

  function switchView(view, options = {}) {
    if (!VALID_VIEWS.has(view)) view = "home";
    state.view = view;
    $$(".view").forEach((section) => {
      const active = section.id === `view-${view}`;
      section.hidden = !active;
      section.classList.toggle("is-active", active);
    });
    $$("[data-view]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.view === view);
    });
    document.title = VIEW_TITLES[view];
    if (options.scroll !== false) {
      window.scrollTo({ top: 0, behavior: "instant" });
      els.mainContent.focus({ preventScroll: true });
    }
    if (options.hash !== false) {
      history.replaceState(null, "", `#${view}`);
    }
  }

  function openTheme(id, options = {}) {
    const theme = themeById(id);
    if (!theme) return;
    els.detailContent.innerHTML = detailTemplate(theme);
    els.detailSheet.hidden = false;
    document.body.classList.add("is-locked");
    requestAnimationFrame(() => {
      els.detailSheet.querySelector(".detail-sheet")?.scrollTo({ top: 0 });
    });
    if (options.hash !== false) {
      history.replaceState(null, "", `#theme=${encodeURIComponent(theme.id)}`);
    }
  }

  function closeDetail(options = {}) {
    els.detailSheet.hidden = true;
    document.body.classList.remove("is-locked");
    if (options.hash !== false) {
      history.replaceState(null, "", `#${state.view}`);
    }
  }

  function coreMindmapTemplate(theme) {
    const groups = new Map();
    for (const stock of theme.coreStocks || []) {
      const groupName = stock.group || stock.direction || "产业环节";
      if (!groups.has(groupName)) groups.set(groupName, new Map());
      const segments = groups.get(groupName);
      const segmentName = stock.segment || "核心候选";
      if (!segments.has(segmentName)) segments.set(segmentName, []);
      segments.get(segmentName).push(stock);
    }
    return `
      <div class="core-map">
        <div class="core-map-root">
          <span class="core-map-orbit" aria-hidden="true"><i></i></span>
          <span>
            <strong>${escapeHtml(theme.name)}</strong>
            <small>产业核心候选 ${theme.coreStocks.length} 个</small>
          </span>
        </div>
        <div class="core-map-branches">
          ${[...groups.entries()].map(([groupName, segments]) => `
            <section class="core-map-group">
              <header>
                <span class="core-map-dot" aria-hidden="true"></span>
                <strong>${escapeHtml(groupName)}</strong>
              </header>
              <div class="core-map-segments">
                ${[...segments.entries()].map(([segmentName, stocks]) => `
                  <div class="core-map-segment">
                    <span class="core-map-segment-name">${escapeHtml(segmentName)}</span>
                    <div class="core-map-nodes">
                      ${stocks.map((stock) => `
                        <span class="core-map-node ${stock.observed ? "is-observed" : ""}"
                          title="${stock.observed ? "产业核心候选，且出现在历史涨停样本中" : "产业核心候选，近期未出现在涨停样本中"}">
                          ${escapeHtml(stock.name)}
                          ${stock.observed ? "<b>涨</b>" : ""}
                        </span>
                      `).join("")}
                    </div>
                  </div>
                `).join("")}
              </div>
            </section>
          `).join("")}
        </div>
      </div>
    `;
  }

  function detailTemplate(theme) {
    const category = categoryById(theme.category);
    const saved = state.bookmarks.has(theme.id);
    const series = theme.metrics.series || [];
    const recentSeries = series.slice(-6);
    return `
      <section class="detail-hero">
        <span class="detail-category">${escapeHtml(category?.name || "题材")}</span>
        <h1>${escapeHtml(theme.name)}</h1>
        <p>${escapeHtml(theme.summary)}</p>
        <div class="detail-tools">
          <button class="bookmark-btn ${saved ? "is-saved" : ""}" type="button"
            data-action="toggle-bookmark" data-theme-id="${escapeHtml(theme.id)}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 4.5h11v16L12 17l-5.5 3.5z"></path></svg>
            ${saved ? "已收藏" : "收藏题材"}
          </button>
          <span class="tag">${escapeHtml(theme.tags.join(" · "))}</span>
        </div>
      </section>
      <div class="detail-metrics">
        <div class="detail-metric">
          <span>样本热度</span>
          <strong>${theme.metrics.heat}</strong>
          <small>相对编辑排序</small>
        </div>
        <div class="detail-metric">
          <span>核心 / 盘面</span>
          <strong>${theme.metrics.coreCandidates || 0} / ${theme.metrics.uniqueStocks}</strong>
          <small>候选池 / 涨停样本</small>
        </div>
        <div class="detail-metric">
          <span>近30日样本</span>
          <strong>${theme.metrics.recent30Appearances}</strong>
          <small>首板出现次数</small>
        </div>
        <div class="detail-metric">
          <span>公开催化</span>
          <strong>${theme.eventCount}</strong>
          <small>韭研公开页</small>
        </div>
      </div>
      <div class="detail-body">
        <section class="detail-section">
          <div class="detail-section-head">
            <h2>产业链框架</h2>
            <span>研究路径 · 非业务认定</span>
          </div>
          <div class="chain-mini">
            ${theme.chain.map((stage) => `
              <div class="chain-mini-row">
                <strong>${escapeHtml(stage.stage)}</strong>
                <div>${stage.items.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>
              </div>
            `).join("")}
          </div>
        </section>

        <section class="detail-section">
          <div class="detail-section-head">
            <h2>继续验证什么</h2>
            <span>证据优先级从高到低</span>
          </div>
          <div class="watch-list">
            ${theme.watch.map((item, index) => `
              <div class="watch-card">
                <span>0${index + 1}</span>
                <p>${escapeHtml(item)}</p>
              </div>
            `).join("")}
          </div>
        </section>

        <section class="detail-section">
          <div class="detail-section-head">
            <h2>产业核心候选</h2>
            <span>来自产业清单 · 待公告核验</span>
          </div>
          <p class="core-pool-note">这些公司不一定近期涨停，但属于对应产业链环节的核心候选。清单只证明产业方向归属，不证明收入占比、订单或题材纯度。</p>
          ${theme.coreStocks?.length
            ? coreMindmapTemplate(theme)
            : '<div class="no-data">该题材暂未配置产业核心候选池</div>'}
        </section>

        <section class="detail-section">
          <div class="detail-section-head">
            <h2>盘面涨停样本</h2>
            <span>样本 ${formatShortDate(state.data.meta.historyStart)}—${formatShortDate(state.data.meta.historyEnd)}</span>
          </div>
          ${theme.stocks.length ? `
            <div class="stock-list">
              ${theme.stocks.slice(0, 14).map((stock) => `
                <div class="stock-row">
                  <span class="stock-name">
                    <strong>${escapeHtml(stock.name)}</strong>
                    <small>${escapeHtml(stock.code)}</small>
                  </span>
                  <span class="board-pill">${stock.latestBoard ? `${stock.latestBoard}板` : "线索"}</span>
                  <span class="stock-reason">${escapeHtml(stock.latestReason || stock.primaryTheme || "公开题材样本")}</span>
                  <time class="stock-date">${escapeHtml(formatShortDate(stock.lastSeen))}</time>
                </div>
              `).join("")}
            </div>
          ` : '<div class="no-data">暂无股票样本</div>'}
        </section>

        <section class="detail-section">
          <div class="detail-section-head">
            <h2>相关公开线索</h2>
            <span>点击回到原文</span>
          </div>
          ${theme.events.length ? `
            <div class="detail-event-list">
              ${theme.events.map((event) => `
                <a class="detail-event" href="${escapeHtml(safeUrl(event.url))}" target="_blank" rel="noopener noreferrer">
                  <time>${escapeHtml(formatFullDate(event.date))}</time>
                  <span>${escapeHtml(event.title)}</span>
                  <i>↗</i>
                </a>
              `).join("")}
            </div>
          ` : '<div class="no-data">近期公开页暂无该题材的可追溯标题线索</div>'}
        </section>

        <section class="detail-section">
          <div class="detail-section-head">
            <h2>近期样本曲线</h2>
            <span>周度首板出现次数</span>
          </div>
          <div class="watch-list">
            ${recentSeries.map((point) => `
              <div class="watch-card">
                <span>${escapeHtml(formatShortDate(point.week))}</span>
                <p>样本出现 ${point.count} 次</p>
              </div>
            `).join("") || '<div class="no-data">本题材主要来自公开事件线索，暂无历史首板别名样本</div>'}
          </div>
        </section>
      </div>
    `;
  }

  function toggleBookmark(id) {
    const theme = themeById(id);
    if (!theme) return;
    if (state.bookmarks.has(id)) {
      state.bookmarks.delete(id);
      toast(`已取消收藏「${theme.name}」`);
    } else {
      state.bookmarks.add(id);
      toast(`已收藏「${theme.name}」`);
    }
    saveBookmarks();
    renderBookmarks();
    updateBookmarkChrome();
    const button = els.detailContent.querySelector("[data-action='toggle-bookmark']");
    if (button) {
      const saved = state.bookmarks.has(id);
      button.classList.toggle("is-saved", saved);
      button.lastChild.textContent = saved ? "已收藏" : "收藏题材";
    }
  }

  function renderAbout() {
    const meta = state.data.meta;
    els.aboutIntro.textContent =
      `当前快照生成于 ${meta.generatedAt.replace("T", " ").slice(0, 16)}。历史样本覆盖 ${meta.historyStart} 至 ${meta.historyEnd}，公开事件收录至 ${meta.publicEventDate}。`;
    els.sourceList.innerHTML = meta.sourceSummary.map((source) => `
      <div class="source-item"><i></i><div><b>${escapeHtml(source.split("：")[0])}</b><span>${escapeHtml(source.split("：").slice(1).join("：") || source)}</span></div></div>
    `).join("");

    els.projectAudit.innerHTML = `
      <h3>GitHub 项目核对</h3>
      ${state.data.research.map((project) => `
        <div class="project-card">
          <a href="${escapeHtml(safeUrl(project.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(project.repo)}</a>
          <span>★ ${project.stars}</span>
          <em>${escapeHtml(project.license)}</em>
          <small>${escapeHtml(project.verdict)}</small>
        </div>
      `).join("")}
    `;
  }

  function openAbout() {
    els.aboutModal.hidden = false;
    document.body.classList.add("is-locked");
  }

  function closeAbout() {
    els.aboutModal.hidden = true;
    if (els.detailSheet.hidden) document.body.classList.remove("is-locked");
  }

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      window.navigator.standalone === true;
  }

  function installGuide() {
    const ua = navigator.userAgent;
    const isIOS = /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (isIOS) {
      return {
        intro: "在 Safari 中把题材库添加到主屏幕，即可像 App 一样全屏打开并离线使用。",
        steps: [
          "使用 Safari 打开当前页面。",
          "点击底部的“分享”按钮。",
          "选择“添加到主屏幕”，再点右上角“添加”。",
        ],
      };
    }
    if (/Android/i.test(ua)) {
      return {
        intro: "在 Chrome 中安装后，题材库会出现在手机桌面，并可离线打开。",
        steps: [
          "点击 Chrome 右上角的三点菜单。",
          "选择“安装应用”或“添加到主屏幕”。",
          "确认安装后，从桌面图标打开。",
        ],
      };
    }
    return {
      intro: "如果浏览器提供一键安装按钮，可直接安装；也可以从地址栏的安装图标完成。",
      steps: [
        "查看 Chrome / Edge 地址栏右侧是否出现安装图标。",
        "也可打开浏览器菜单，选择“安装潜庐题材库”或“安装应用”。",
        "安装完成后，可从桌面或应用列表直接打开。",
      ],
    };
  }

  function openInstall() {
    const guide = installGuide();
    els.installIntro.textContent = guide.intro;
    els.installSteps.innerHTML = guide.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("");
    els.nativeInstallBtn.hidden = !state.installPrompt;
    els.installModal.hidden = false;
    document.body.classList.add("is-locked");
  }

  function closeInstall() {
    els.installModal.hidden = true;
    if (els.detailSheet.hidden && els.aboutModal.hidden) {
      document.body.classList.remove("is-locked");
    }
  }

  let toastTimer = 0;
  function toast(message) {
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    toastTimer = setTimeout(() => els.toast.classList.remove("is-visible"), 2200);
  }

  function updateNetworkStatus() {
    const online = navigator.onLine;
    els.offlineChip.classList.toggle("is-offline", !online);
    els.networkText.textContent = online ? "在线" : "离线可用";
  }

  function handleHash() {
    if (!state.data) return;
    const raw = location.hash.replace(/^#/, "");
    if (raw.startsWith("theme=")) {
      const id = decodeURIComponent(raw.slice(6));
      openTheme(id, { hash: false });
      return;
    }
    const view = VALID_VIEWS.has(raw) ? raw : "home";
    switchView(view, { hash: false, scroll: false });
  }

  function bindEvents() {
    document.addEventListener("click", (event) => {
      const viewButton = event.target.closest("[data-view]");
      if (viewButton) {
        switchView(viewButton.dataset.view);
        return;
      }

      const jump = event.target.closest("[data-jump]");
      if (jump) {
        switchView(jump.dataset.jump);
        return;
      }

      const layoutButton = event.target.closest("[data-layout]");
      if (layoutButton) {
        state.libraryLayout = layoutButton.dataset.layout === "cards" ? "cards" : "mindmap";
        saveLibraryLayout(state.libraryLayout);
        renderLibrary();
        return;
      }

      const themeButton = event.target.closest("[data-theme]");
      if (themeButton?.dataset.theme) {
        openTheme(themeButton.dataset.theme);
        return;
      }

      const categoryButton = event.target.closest("[data-category]");
      if (categoryButton) {
        state.category = categoryButton.dataset.category;
        if (state.view !== "library") switchView("library");
        renderLibrary();
        return;
      }

      const chainButton = event.target.closest("[data-chain-theme]");
      if (chainButton) {
        state.chainTheme = chainButton.dataset.chainTheme;
        renderChain();
        return;
      }

      const toggle = event.target.closest("[data-action='toggle-bookmark']");
      if (toggle) {
        toggleBookmark(toggle.dataset.themeId);
        return;
      }

      const close = event.target.closest("[data-close]");
      if (close?.dataset.close === "detail") {
        closeDetail();
        return;
      }
      if (close?.dataset.close === "about") {
        closeAbout();
        return;
      }
      if (close?.dataset.close === "install") {
        closeInstall();
      }
    });

    els.globalSearch.addEventListener("input", (event) => {
      state.query = event.target.value.trim();
      if (state.query && state.view !== "library") switchView("library", { scroll: false });
      renderLibrary();
      updateSearchInputs("global");
    });

    els.sortSelect.addEventListener("change", (event) => {
      state.sort = event.target.value;
      renderLibrary();
    });

    els.clearSearchBtn.addEventListener("click", () => {
      state.query = "";
      state.category = "all";
      renderLibrary();
      updateSearchInputs();
    });

    els.aboutBtn.addEventListener("click", openAbout);
    els.footerAboutBtn.addEventListener("click", openAbout);
    els.installBtn.addEventListener("click", openInstall);

    window.addEventListener("online", updateNetworkStatus);
    window.addEventListener("offline", updateNetworkStatus);
    window.addEventListener("hashchange", handleHash);

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      state.installPrompt = event;
      els.nativeInstallBtn.hidden = false;
      els.installBtn.hidden = isStandalone();
    });

    els.nativeInstallBtn.addEventListener("click", async () => {
      if (!state.installPrompt) return;
      state.installPrompt.prompt();
      const result = await state.installPrompt.userChoice;
      if (result.outcome === "accepted") {
        els.installBtn.hidden = true;
        closeInstall();
        toast("已开始安装题材库");
      }
      state.installPrompt = null;
      els.nativeInstallBtn.hidden = true;
    });

    window.addEventListener("appinstalled", () => {
      els.installBtn.hidden = true;
      closeInstall();
      toast("题材库已安装到主屏幕");
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
        event.preventDefault();
        els.globalSearch.focus();
      }
      if (event.key === "Escape") {
        if (!els.detailSheet.hidden) closeDetail();
        else if (!els.aboutModal.hidden) closeAbout();
        else if (!els.installModal.hidden) closeInstall();
      }
    });
  }

  async function init() {
    cacheElements();
    bindEvents();
    updateNetworkStatus();
    els.installBtn.hidden = isStandalone();

    try {
      const response = await fetch(DATA_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      state.data = await response.json();
      renderAbout();
      render();
      handleHash();
      els.loading.classList.add("is-hidden");
      setTimeout(() => {
        els.loading.hidden = true;
      }, 450);
    } catch (error) {
      console.error(error);
      els.loading.innerHTML = `
        <div class="loading-mark" aria-hidden="true"><span></span><span></span><span></span></div>
        <p>题材数据载入失败<br>请检查 data/themes.json 是否存在</p>
      `;
    }

    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("sw.js").catch((error) => {
          console.warn("Service worker registration failed", error);
        });
      });
    }
  }

  init();
})();
