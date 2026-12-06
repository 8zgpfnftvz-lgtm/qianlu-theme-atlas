(() => {
  "use strict";

  const DATA_URL = "data/themes.json";
  const RADAR_URL = "data/radar.json";
  const BOOKMARK_KEY = "qianlu-theme-bookmarks-v1";
  const VALID_VIEWS = new Set(["home", "library", "events", "bookmarks"]);
  const VIEW_TITLES = {
    home: "潜庐 · 题材库",
    library: "题材库 · 潜庐",
    events: "催化时间轴 · 潜庐题材库",
    bookmarks: "收藏 · 潜庐题材库",
  };

  const state = {
    data: null,
    radar: null,
    view: "library",
    category: "all",
    query: "",
    sort: "heat",
    bookmarks: loadBookmarks(),
    installPrompt: null,
    stockChartCache: new Map(),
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
      "radarMeta",
      "newThemeCount",
      "newThemeRadar",
      "mysticRadar",
      "freshSignals",
      "pulseList",
      "categoryMosaic",
      "librarySearchWrap",
      "libraryCount",
      "categoryFilters",
      "activeFilterText",
      "sortSelect",
      "themeGrid",
      "libraryEmpty",
      "clearSearchBtn",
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
      "stockModal",
      "stockDetailContent",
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

  function stockSymbol(code) {
    const value = String(code || "");
    if (/^(4|8|92)/.test(value)) return `bj${value}`;
    if (/^(6|9)/.test(value)) return `sh${value}`;
    return `sz${value}`;
  }

  function loadBookmarks() {
    try {
      const parsed = JSON.parse(localStorage.getItem(BOOKMARK_KEY) || "[]");
      return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch {
      return new Set();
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
      { label: "关联标的", value: stocks.length, sub: "核心候选 + 历史涨停" },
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

    renderRadar();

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

  function renderRadar() {
    if (!els.newThemeRadar || !els.mysticRadar) return;
    const radar = state.radar || {
      meta: {},
      newThemes: [],
      mysticThemes: [],
    };
    const newThemes = radar.newThemes || [];
    const mysticThemes = radar.mysticThemes || [];
    els.newThemeCount.textContent = String(newThemes.length);
    els.radarMeta.textContent = radar.meta?.marketDate
      ? `市场 ${formatShortDate(radar.meta.marketDate)} · 新题材 ${newThemes.length} · 玄学 ${mysticThemes.length}`
      : "暂无扫描结果";
    els.newThemeRadar.innerHTML = radarItemsTemplate(newThemes, "暂无新题材候选");
    els.mysticRadar.innerHTML = radarItemsTemplate(mysticThemes, "暂无玄学映射信号");
  }

  function radarItemsTemplate(items, emptyText) {
    if (!items.length) {
      return `<div class="radar-empty">${escapeHtml(emptyText)}</div>`;
    }
    return items.map((item) => `
      <article class="radar-item">
        <header>
          <strong>${escapeHtml(item.term)}</strong>
          <span>${escapeHtml(item.state)}</span>
        </header>
        <p>
          ${item.stockCount} 只样本
          ${item.articleCount ? ` · ${item.articleCount} 条相关标题` : ""}
        </p>
        ${item.stocks?.length ? `
          <div class="radar-stocks">
            ${item.stocks.slice(0, 8).map((name) => `<span>${escapeHtml(name)}</span>`).join("")}
          </div>
        ` : '<div class="radar-stocks muted">标的待归类</div>'}
        ${item.sourceTitles?.length
          ? `<footer>${escapeHtml(item.sourceTitles[0])}</footer>`
          : ""}
      </article>
    `).join("");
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
    els.librarySearchWrap.hidden = false;
    els.categoryFilters.hidden = false;
    const sortControl = $(".sort-control");
    if (sortControl) sortControl.hidden = false;
    els.themeGrid.hidden = themes.length === 0;
    els.themeGrid.innerHTML = groupedThemeCardsTemplate(themes);
    const inlineCount = $("#inlineSearchCount");
    if (inlineCount) inlineCount.textContent = `${themes.length} 条`;
  }

  function groupedThemeCardsTemplate(themes) {
    const groups = state.data.categories
      .filter((category) => category.id !== "all")
      .map((category) => ({
        category,
        themes: themes.filter((theme) => theme.category === category.id),
      }))
      .filter((group) => group.themes.length > 0);
    return groups.map((group) => `
      <section class="theme-direction-group">
        <header>
          <strong>${escapeHtml(group.category.name)}</strong>
          <span>${group.themes.length} 个题材</span>
        </header>
        <div class="theme-grid-inner">
          ${group.themes.map((theme) => themeCardTemplate(theme)).join("")}
        </div>
      </section>
    `).join("");
  }

  function mindmapTemplate(themes) {
    const category = categoryById(state.category);
    const rootMode = state.category === "all" && !state.query;
    const rootTitle = rootMode ? "题材库" : state.query ? "搜索结果" : category?.name || "题材库";
    const rootSub = rootMode
      ? `${themes.length} 个题材 · ${state.data.categories.filter((item) => item.id !== "all" && item.id !== "other").length} 个重点方向`
      : `${themes.length} 个匹配题材`;
    const accents = ["var(--accent)", "var(--jade)", "var(--gold)", "#617ed1", "#b2657d", "#4f8b76"];
    const categories = state.data.categories
      .filter((item) => item.id !== "all")
      .map((item, index) => ({
        id: item.id,
        name: item.name,
        short: item.short || item.name,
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
        attribute: `data-category="${escapeHtml(item.id)}" title="${escapeHtml(item.name)}"`,
        name: item.short,
        meta: `${item.count} 个题材`,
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
        <div class="mind-leaf-list ${rootMode ? "is-categories" : "is-themes"}">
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
    return `
      <button class="theme-card" type="button" data-theme="${escapeHtml(theme.id)}">
        <span class="card-topline">
          <span class="category-label">${escapeHtml(category?.name || "题材")}</span>
          <span class="freshness">${theme.freshness ? formatShortDate(theme.freshness) : "样本"}</span>
        </span>
        <h3>${escapeHtml(theme.name)}</h3>
        <span class="card-footer">
          <span class="card-metrics">
            <span><b>${theme.metrics.coreCandidates || 0}</b>核心</span>
            <span><b>${theme.metrics.uniqueStocks}</b>历史涨停</span>
            <span><b>${theme.metrics.heat}</b>热度</span>
          </span>
          <span class="card-arrow">↗</span>
        </span>
      </button>
    `;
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
                        <button class="core-map-node ${stock.observed ? "is-observed" : ""}"
                          type="button"
                          data-stock-name="${escapeHtml(stock.name)}"
                          data-stock-code="${escapeHtml(stock.code || "")}"
                          title="${stock.observed ? "产业核心候选，且出现在历史涨停样本中" : "产业核心候选，近期未出现在涨停样本中"}">
                          ${escapeHtml(stock.name)}
                          ${stock.code ? `<small>${escapeHtml(stock.code)}</small>` : ""}
                          ${stock.observed ? "<b>涨</b>" : ""}
                        </button>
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

  function historicalStockRowsTemplate(stocks) {
    return `
      <div class="stock-list">
        ${stocks.map((stock) => `
          <div class="stock-row">
            <span class="stock-name">
              <strong>${escapeHtml(stock.name)}</strong>
              <small>${escapeHtml(stock.code)}</small>
            </span>
            <span class="board-pill">${stock.latestBoard ? `${stock.latestBoard}板` : "历史"}</span>
            <span class="stock-reason">${escapeHtml(stock.latestReason || stock.primaryTheme || "历史涨停样本")}</span>
            <time class="stock-date">${escapeHtml(formatShortDate(stock.lastSeen))}</time>
          </div>
        `).join("")}
      </div>
    `;
  }

  function detailTemplate(theme) {
    const category = categoryById(theme.category);
    const saved = state.bookmarks.has(theme.id);
    const visibleStocks = theme.stocks.slice(0, 12);
    const remainingStocks = theme.stocks.slice(12);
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
          <span>历史热度</span>
          <strong>${theme.metrics.heat}</strong>
          <small>历史样本相对排序</small>
        </div>
        <div class="detail-metric">
          <span>核心 / 历史</span>
          <strong>${theme.metrics.coreCandidates || 0} / ${theme.metrics.uniqueStocks}</strong>
          <small>候选池 / 历史涨停</small>
        </div>
        <div class="detail-metric">
          <span>近30日历史</span>
          <strong>${theme.metrics.recent30Appearances}</strong>
          <small>历史首板出现次数</small>
        </div>
        <div class="detail-metric">
          <span>历史催化</span>
          <strong>${theme.eventCount}</strong>
          <small>韭研公开页</small>
        </div>
      </div>
      <div class="detail-body">
        <section class="detail-section">
          <div class="detail-section-head">
            <h2>产业结构</h2>
            <span>产业路径 + 核心验证</span>
          </div>
          <div class="detail-brief">
            <p>
              <b>产业链</b>
              ${theme.chain.map((stage) => `${escapeHtml(stage.stage)}：${escapeHtml(stage.items.join(" / "))}`).join(" → ")}
            </p>
            <p><b>验证点</b>${theme.watch.map(escapeHtml).join("、")}</p>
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
            <h2>历史涨停样本</h2>
            <span>${theme.stocks.length} 只 · ${formatShortDate(state.data.meta.historyStart)}—${formatShortDate(state.data.meta.historyEnd)}</span>
          </div>
          ${theme.stocks.length ? `
            ${historicalStockRowsTemplate(visibleStocks)}
            ${remainingStocks.length ? `
              <details class="stock-list-more">
                <summary>展开全部 ${theme.stocks.length} 只历史涨停样本</summary>
                ${historicalStockRowsTemplate(remainingStocks)}
              </details>
            ` : ""}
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

  function stockContext(name, code) {
    for (const theme of state.data?.themes || []) {
      const stock = (theme.coreStocks || []).find((item) =>
        (code && item.code === code) || item.name === name
      );
      if (stock) return { stock, theme };
    }
    return { stock: { name, code, partners: [] }, theme: null };
  }

  async function loadStockChart(symbol) {
    if (state.stockChartCache.has(symbol)) return state.stockChartCache.get(symbol);
    let rows = [];
    let source = "";
    const code = symbol.slice(2);

    // Tonghuashun is the primary source.
    try {
      const response = await fetch(
        `https://d.10jqka.com.cn/v6/line/hs_${encodeURIComponent(code)}/01/last.js`
      );
      if (response.ok) {
        const text = await response.text();
        const matched = text.match(/^[\s\S]*?\((\{[\s\S]*\})\)\s*;?\s*$/);
        if (matched) {
          const payload = JSON.parse(matched[1]);
          rows = String(payload.data || "").split(";").filter(Boolean).slice(-60).map((line) => {
            const fields = line.split(",");
            return {
              date: fields[0],
              open: Number(fields[1]),
              high: Number(fields[2]),
              low: Number(fields[3]),
              close: Number(fields[4]),
              volume: Number(fields[5]),
            };
          });
          source = "同花顺";
        }
      }
    } catch {
      rows = [];
    }

    // Tencent fallback.
    if (!rows.length) {
      try {
        const response = await fetch(
          `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${encodeURIComponent(symbol)},day,,,60,qfq`
        );
        if (response.ok) {
          const payload = await response.json();
          const item = payload?.data?.[symbol] || {};
          rows = (item.qfqday || item.day || []).slice(-60).map((row) => ({
            date: row[0],
            open: Number(row[1]),
            close: Number(row[2]),
            high: Number(row[3]),
            low: Number(row[4]),
            volume: Number(row[5]),
          }));
          if (rows.length) source = "腾讯行情";
        }
      } catch {
        rows = [];
      }
    }

    // Eastmoney final fallback.
    if (!rows.length) {
      const market = symbol.startsWith("sh") ? "1" : "0";
      try {
        const response = await fetch(
          `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${market}.${code}&klt=101&fqt=1&beg=20260101&end=20500101&lmt=60&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56`
        );
        if (response.ok) {
          const payload = await response.json();
          rows = (payload?.data?.klines || []).slice(-60).map((line) => {
            const fields = line.split(",");
            return {
              date: fields[0],
              open: Number(fields[1]),
              close: Number(fields[2]),
              high: Number(fields[3]),
              low: Number(fields[4]),
              volume: Number(fields[5]),
            };
          });
          if (rows.length) source = "东方财富";
        }
      } catch {
        rows = [];
      }
    }
    const chart = rows.filter((row) =>
      row.date &&
      Number.isFinite(row.open) &&
      Number.isFinite(row.close) &&
      Number.isFinite(row.high) &&
      Number.isFinite(row.low) &&
      Number.isFinite(row.volume) &&
      row.close > 0
    );
    if (!chart.length) source = "";
    state.stockChartCache.set(symbol, { rows: chart, source });
    return { rows: chart, source };
  }

  function chartSvg(rows) {
    if (!rows.length) {
      return '<div class="stock-chart-empty">日线数据暂不可用</div>';
    }
    const width = 640;
    const height = 336;
    const pad = { left: 46, right: 14, top: 16, bottom: 24 };
    const priceBottom = 238;
    const volumeTop = 258;
    const volumeBottom = height - pad.bottom;
    const highs = rows.map((row) => row.high);
    const lows = rows.map((row) => row.low);
    let min = Math.min(...lows);
    let max = Math.max(...highs);
    const margin = (max - min) * 0.08 || max * 0.02 || 1;
    min -= margin;
    max += margin;
    const plotWidth = width - pad.left - pad.right;
    const step = plotWidth / rows.length;
    const bodyWidth = Math.max(2, Math.min(7, step * 0.58));
    const x = (index) => pad.left + (index + 0.5) * step;
    const y = (value) => pad.top + (max - value) / (max - min) * (priceBottom - pad.top);
    const maxVolume = Math.max(...rows.map((row) => row.volume), 1);
    const candles = rows.map((row, index) => {
      const color = row.close >= row.open ? "var(--up)" : "var(--down)";
      const xCenter = x(index);
      const openY = y(row.open);
      const closeY = y(row.close);
      const bodyY = Math.min(openY, closeY);
      const bodyHeight = Math.max(1.2, Math.abs(closeY - openY));
      const volumeHeight = row.volume / maxVolume * (volumeBottom - volumeTop);
      return `
        <line x1="${xCenter.toFixed(1)}" y1="${y(row.high).toFixed(1)}"
          x2="${xCenter.toFixed(1)}" y2="${y(row.low).toFixed(1)}"
          stroke="${color}" stroke-width="1"></line>
        <rect x="${(xCenter - bodyWidth / 2).toFixed(1)}" y="${bodyY.toFixed(1)}"
          width="${bodyWidth.toFixed(1)}" height="${bodyHeight.toFixed(1)}"
          rx="0.6" fill="${color}"></rect>
        <rect x="${(xCenter - bodyWidth / 2).toFixed(1)}"
          y="${(volumeBottom - volumeHeight).toFixed(1)}"
          width="${bodyWidth.toFixed(1)}" height="${volumeHeight.toFixed(1)}"
          fill="${color}" opacity="0.58"></rect>
      `;
    }).join("");
    const labelIndexes = [...new Set([0, Math.floor((rows.length - 1) / 2), rows.length - 1])];
    return `
      <svg class="stock-line-chart" viewBox="0 0 ${width} ${height}" role="img"
        aria-label="近60个交易日K线与成交量">
        <line x1="${pad.left}" y1="${priceBottom}" x2="${width - pad.right}"
          y2="${priceBottom}" stroke="var(--line)"></line>
        <line x1="${pad.left}" y1="${volumeTop - 7}" x2="${width - pad.right}"
          y2="${volumeTop - 7}" stroke="var(--line)"></line>
        ${candles}
        <text x="4" y="${pad.top + 5}" class="chart-axis">${max.toFixed(2)}</text>
        <text x="4" y="${priceBottom}" class="chart-axis">${min.toFixed(2)}</text>
        <text x="4" y="${volumeTop + 7}" class="chart-axis">VOL</text>
        ${labelIndexes.map((index) => `
          <text x="${x(index)}" y="${height - 7}" class="chart-axis"
            text-anchor="${index === 0 ? "start" : index === rows.length - 1 ? "end" : "middle"}">
            ${escapeHtml(rows[index].date.slice(5))}
          </text>
        `).join("")}
      </svg>
    `;
  }

  async function openStock(name, code) {
    const { stock, theme } = stockContext(name, code);
    const partners = stock.partners || [];
    els.stockDetailContent.innerHTML = `
      <header class="stock-modal-head">
        <p class="eyebrow">CORE STOCK</p>
        <h2 id="stockModalTitle">${escapeHtml(stock.name)}</h2>
        <div class="stock-modal-meta">
          ${stock.code ? `<code>${escapeHtml(stock.code)}</code>` : ""}
          ${theme ? `<span>${escapeHtml(theme.name)}</span>` : ""}
          ${stock.observed ? "<b>历史有涨停样本</b>" : ""}
        </div>
        ${stock.chainPath ? `<p>${escapeHtml(stock.chainPath)}</p>` : ""}
      </header>
      <div class="stock-modal-body">
        <section>
          <div class="stock-section-head">
            <h3>近60日K线与成交量</h3>
            <span id="stockChartSource">同花顺 · 前复权 · 红涨绿跌</span>
          </div>
          <div id="stockChart" class="stock-chart">正在加载日线…</div>
        </section>
        <section>
          <div class="stock-section-head">
            <h3>合作 / 供应链关联</h3>
            <span>公开合作与市场关联分开标注</span>
          </div>
          <div class="partner-list">
            ${partners.length ? partners.map((partner) => `
              <article class="partner-item">
                <div>
                  <strong>${escapeHtml(partner.name)}</strong>
                  <p>${escapeHtml(partner.relation)}</p>
                </div>
                <span>${escapeHtml(partner.status)}</span>
              </article>
            `).join("") : '<div class="no-data">暂无已整理的合作或供应链关联</div>'}
          </div>
          <p class="partner-note">未标注“公开合作/公开客户”的关系仅为市场供应链线索，需回到公司公告和客户披露核验。</p>
        </section>
      </div>
    `;
    els.stockModal.hidden = false;
    document.body.classList.add("is-locked");
    const symbol = stockSymbol(stock.code);
    const chartData = await loadStockChart(symbol);
    const chartEl = $("#stockChart");
    const sourceEl = $("#stockChartSource");
    if (chartEl) chartEl.innerHTML = chartSvg(chartData.rows);
    if (sourceEl && chartData.source) {
      sourceEl.textContent = `${chartData.source} · 前复权 · 红涨绿跌`;
    }
  }

  function closeStock() {
    els.stockModal.hidden = true;
    if (els.detailSheet.hidden && els.aboutModal.hidden && els.installModal.hidden) {
      document.body.classList.remove("is-locked");
    }
  }

  function bindEdgeSwipe(element, closeFn) {
    if (!element) return;
    let tracking = false;
    let startX = 0;
    let startY = 0;
    let direction = 0;

    element.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      const width = window.innerWidth;
      const fromLeft = touch.clientX <= 28;
      const fromRight = touch.clientX >= width - 28;
      if (!fromLeft && !fromRight) return;
      tracking = true;
      direction = fromLeft ? 1 : -1;
      startX = touch.clientX;
      startY = touch.clientY;
      element.style.transition = "none";
    }, { passive: true });

    element.addEventListener("touchmove", (event) => {
      if (!tracking || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = (touch.clientX - startX) * direction;
      const dy = touch.clientY - startY;
      if (dx > 6 && Math.abs(dx) > Math.abs(dy)) {
        event.preventDefault();
        const translate = Math.max(0, dx) * direction;
        element.style.transform = `translateX(${translate}px)`;
        element.style.opacity = String(Math.max(0.55, 1 - Math.max(0, dx) / 420));
      }
    }, { passive: false });

    const finish = (event) => {
      if (!tracking) return;
      tracking = false;
      const touch = event.changedTouches?.[0];
      const dx = touch ? (touch.clientX - startX) * direction : 0;
      element.style.transition = "transform 180ms ease, opacity 180ms ease";
      if (dx >= 70) {
        element.style.transform = `translateX(${direction * window.innerWidth}px)`;
        element.style.opacity = "0";
        setTimeout(() => {
          closeFn();
          element.style.transition = "";
          element.style.transform = "";
          element.style.opacity = "";
        }, 150);
      } else {
        element.style.transform = "";
        element.style.opacity = "";
      }
    };
    element.addEventListener("touchend", finish, { passive: true });
    element.addEventListener("touchcancel", finish, { passive: true });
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
    const view = VALID_VIEWS.has(raw) ? raw : "library";
    switchView(view, { hash: false, scroll: false });
  }

  function bindEvents() {
    bindEdgeSwipe($(".stock-modal"), closeStock);
    bindEdgeSwipe($(".detail-sheet"), closeDetail);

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

      const stockButton = event.target.closest("[data-stock-name]");
      if (stockButton) {
        openStock(stockButton.dataset.stockName, stockButton.dataset.stockCode || "");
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
        return;
      }
      if (close?.dataset.close === "stock") {
        closeStock();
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
        if (!els.stockModal.hidden) closeStock();
        else if (!els.detailSheet.hidden) closeDetail();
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
      const [response, radarResponse] = await Promise.all([
        fetch(DATA_URL),
        fetch(RADAR_URL).catch(() => null),
      ]);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      state.data = await response.json();
      state.radar = radarResponse?.ok
        ? await radarResponse.json()
        : { meta: {}, newThemes: [], mysticThemes: [] };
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
