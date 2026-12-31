// ==UserScript==
// @name         Zhihu Question Info
// @namespace    https://www.zhihu.com/
// @version      0.4.2
// @description  Show Zhihu question and column timing info: feed card type dot and time, answer publish/edit times on question pages, and publish/edit times on column article pages. Uses the page's embedded data first; question edit history and the first answer are loaded and cached only when manually requested.
// @match        https://www.zhihu.com/*
// @match        https://zhuanlan.zhihu.com/*
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  if (window.top !== window.self) return;
  if (window.__zhihuQuestionInfoLoaded) return;

  const STYLE_ID = 'zhihu-question-info-style';
  const BAR_CLASS = 'zhq-info';
  const BAR_SELECTOR = `.${BAR_CLASS}`;
  const DETAIL_MODE = 'detail';
  const FEED_MODE = 'feed';
  const DETAIL_BAR_SELECTOR = `${BAR_SELECTOR}[data-zhq-mode="${DETAIL_MODE}"]`;
  const FEED_BAR_SELECTOR = `${BAR_SELECTOR}[data-zhq-mode="${FEED_MODE}"]`;
  const LOG_CACHE_PREFIX = 'zhq-info:log:v1:';
  const FIRST_CACHE_PREFIX = 'zhq-info:first:v1:';
  const META_CACHE_PREFIX = 'zhq-info:meta:v1:';
  const LOG_CACHE_TTL = 24 * 60 * 60 * 1000;
  const FIRST_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
  const META_CACHE_TTL = 24 * 60 * 60 * 1000;
  const LOG_DISPLAY_LIMIT = 12;
  const LOG_STORE_LIMIT = 100;
  const FIRST_ANSWER_INCLUDE = encodeURIComponent('data[*].created_time,updated_time,author.name,author.url_token');

  const state = {
    qid: null,
    info: null,
    bar: null,
    log: null,
    logOpen: false,
    logLoading: false,
    logError: '',
    first: null,
    firstLoading: false,
    firstError: '',
    noAnswer: false,
  };
  const feedStates = new Map();

  function installStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .${BAR_CLASS} {
        margin: 10px 0 4px;
        padding: 9px 12px;
        border: 1px solid var(--MapUIFrame09A, #ebeced);
        border-radius: 8px;
        background: var(--MapUIFrame10A, #f8f8fa);
        color: var(--MapText04A, #535861);
        font-size: 13px;
        line-height: 20px;
        box-sizing: border-box;
      }
      .${BAR_CLASS} * {
        box-sizing: border-box;
      }
      .${BAR_CLASS}__row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 18px;
      }
      .${BAR_CLASS}__item {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .${BAR_CLASS}__label {
        flex: none;
        color: var(--MapText06A, #9196a1);
        font-size: 12px;
      }
      .${BAR_CLASS}__value {
        color: var(--MapText02A, #191b1f);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .${BAR_CLASS}__value--muted {
        color: var(--MapText06A, #9196a1);
      }
      .${BAR_CLASS}__link {
        color: var(--MapText02A, #191b1f);
        text-decoration: none;
      }
      .${BAR_CLASS}__link:hover {
        color: var(--MapInfo, #1772f6);
        text-decoration: underline;
      }
      .${BAR_CLASS}__author {
        max-width: 10em;
        overflow: hidden;
        color: var(--MapText06A, #9196a1);
        font-size: 12px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .${BAR_CLASS}__spacer {
        flex: 1 1 auto;
      }
      .${BAR_CLASS}__btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        min-height: 24px;
        padding: 1px 9px;
        border: 1px solid var(--MapUIFrame08A, #c4c7ce);
        border-radius: 999px;
        background: var(--MapUIFrame99A, #fff);
        color: var(--MapText03A, #373a40);
        font: inherit;
        font-size: 12px;
        line-height: 18px;
        cursor: pointer;
      }
      .${BAR_CLASS}__btn:hover:not(:disabled) {
        border-color: var(--MapInfo, #1772f6);
        color: var(--MapInfo, #1772f6);
      }
      .${BAR_CLASS}__btn:disabled {
        opacity: 0.6;
        cursor: default;
      }
      .${BAR_CLASS}__error {
        color: #d95350;
        font-size: 12px;
      }
      .${BAR_CLASS}__details {
        display: none;
        margin-top: 9px;
        padding-top: 9px;
        border-top: 1px dashed var(--MapUIFrame08A, #c4c7ce);
      }
      .${BAR_CLASS}--open .${BAR_CLASS}__details {
        display: block;
      }
      .${BAR_CLASS}__log {
        display: grid;
        gap: 7px;
        max-height: 320px;
        margin: 0;
        padding: 0;
        overflow: auto;
        list-style: none;
      }
      .${BAR_CLASS}__log-item {
        display: grid;
        grid-template-columns: 148px minmax(0, 1fr);
        gap: 8px;
        align-items: start;
      }
      .${BAR_CLASS}__log-time {
        color: var(--MapText06A, #9196a1);
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .${BAR_CLASS}__log-body {
        min-width: 0;
      }
      .${BAR_CLASS}__log-head {
        color: var(--MapText03A, #373a40);
      }
      .${BAR_CLASS}__log-actor {
        font-weight: 600;
      }
      .${BAR_CLASS}__log-action {
        margin-left: 6px;
      }
      .${BAR_CLASS}__log-detail {
        margin-top: 1px;
        color: var(--MapText06A, #9196a1);
        font-size: 12px;
        line-height: 18px;
        overflow-wrap: anywhere;
      }
      .${BAR_CLASS}__log-empty {
        color: var(--MapText06A, #9196a1);
      }
      .${BAR_CLASS}__footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 4px 12px;
        margin-top: 9px;
        color: var(--MapText06A, #9196a1);
        font-size: 12px;
      }
      .${BAR_CLASS}__footer a {
        color: var(--MapInfo, #1772f6);
        text-decoration: none;
      }
      .${BAR_CLASS}__footer a:hover {
        text-decoration: underline;
      }
      .${BAR_CLASS}--feed {
        display: inline-flex;
        align-items: center;
        margin: 0 0 0 7px;
        padding: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
        font-size: 12px;
        line-height: 18px;
        vertical-align: middle;
        white-space: nowrap;
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__row {
        display: inline-flex;
        align-items: center;
        gap: 0 4px;
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__value {
        color: var(--MapText06A, #9196a1);
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__value--old {
        color: #b45309;
      }
      html[data-theme="dark"] .${BAR_CLASS}--feed .${BAR_CLASS}__value--old {
        color: #f5b544;
      }
      .${BAR_CLASS}__dot {
        display: inline-block;
        flex: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--MapText06A, #9196a1);
      }
      .${BAR_CLASS}__dot--question {
        background: #1772f6;
      }
      .${BAR_CLASS}__dot--article {
        background: #6d4bd1;
      }
      .${BAR_CLASS}__dot--other {
        background: var(--MapText06A, #9196a1);
      }
      html[data-theme="dark"] .${BAR_CLASS}__dot--question {
        background: #73a9ff;
      }
      html[data-theme="dark"] .${BAR_CLASS}__dot--article {
        background: #b79cff;
      }
      html[data-theme="dark"] .${BAR_CLASS}__dot--other {
        background: #9196a1;
      }
      .${BAR_CLASS}__value--old {
        color: #b45309;
      }
      html[data-theme="dark"] .${BAR_CLASS}__value--old {
        color: #f5b544;
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__author,
      .${BAR_CLASS}--feed .${BAR_CLASS}__spacer {
        display: none;
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__btn {
        min-height: 0;
        padding: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
        color: var(--MapText06A, #9196a1);
        font-size: 12px;
        line-height: inherit;
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__btn:hover:not(:disabled) {
        color: var(--MapInfo, #1772f6);
        text-decoration: underline;
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__btn:disabled {
        opacity: 0.7;
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__details {
        margin-top: 5px;
        padding-top: 5px;
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__log {
        max-height: 240px;
      }
      .${BAR_CLASS}--feed .${BAR_CLASS}__log-time {
        font-size: 11px;
      }
      .${BAR_CLASS}__item--old .${BAR_CLASS}__label,
      .${BAR_CLASS}__item--old .${BAR_CLASS}__value {
        color: #b45309;
      }
      .${BAR_CLASS}__item--old .${BAR_CLASS}__label::before {
        content: '';
        display: inline-block;
        width: 6px;
        height: 6px;
        margin-right: 4px;
        border-radius: 50%;
        background: currentColor;
        vertical-align: 1px;
      }
      html[data-theme="dark"] .${BAR_CLASS}__item--old .${BAR_CLASS}__label,
      html[data-theme="dark"] .${BAR_CLASS}__item--old .${BAR_CLASS}__value {
        color: #f5b544;
      }
      .zhq-datetime {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 12px;
        margin: 0 0 8px;
        color: var(--MapText06A, #9196a1);
        font-size: 12px;
        line-height: 18px;
        box-sizing: border-box;
      }
      .zhq-datetime * {
        box-sizing: border-box;
      }
      .zhq-article-info {
        margin-bottom: 10px;
      }
      .zhq-datetime__item {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
      }
      .zhq-datetime__label {
        color: var(--MapText06A, #9196a1);
      }
      .zhq-datetime__value {
        color: var(--MapText04A, #535861);
        font-size: 13px;
        font-variant-numeric: tabular-nums;
      }
      .zhq-datetime__value--muted {
        color: var(--MapText06A, #9196a1);
      }
      html[data-theme="dark"] .zhq-datetime__value {
        color: #c2c6cf;
      }
      html[data-theme="dark"] .zhq-datetime__value--muted {
        color: #9196a1;
      }
      .zhq-datetime__item--highlight .zhq-datetime__label,
      .zhq-datetime__item--highlight .zhq-datetime__value {
        color: #c2410c;
        font-weight: 500;
      }
      html[data-theme="dark"] .zhq-datetime__item--highlight .zhq-datetime__label,
      html[data-theme="dark"] .zhq-datetime__item--highlight .zhq-datetime__value {
        color: #ffb15c;
      }
      .zhq-answer-info {
        display: inline-flex;
        align-items: center;
        flex-wrap: nowrap;
        gap: 0 8px;
        margin: 0 0 0 8px;
        line-height: 17px;
        vertical-align: middle;
        white-space: nowrap;
      }
      @media (max-width: 640px) {
        .${BAR_CLASS}__log-item {
          grid-template-columns: 1fr;
          gap: 1px;
        }
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function create(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function getQuestionId() {
    const match = location.pathname.match(/^\/question\/(\d+)(?:\/|$)/);
    if (!match) return null;
    if (/^\/question\/\d+\/log\/?$/.test(location.pathname)) return null;
    return match[1];
  }

  function pad2(value) {
    return value < 10 ? `0${value}` : String(value);
  }

  function formatTime(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return '';
    const date = new Date(value * 1000);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  }

  function relativeTime(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return '';
    const diff = Math.floor(Date.now() / 1000) - value;
    if (diff < 0) return '未来';
    if (diff < 60) return '刚刚';
    const units = [
      ['年', 365 * 24 * 60 * 60],
      ['个月', 30 * 24 * 60 * 60],
      ['天', 24 * 60 * 60],
      ['小时', 60 * 60],
      ['分钟', 60],
    ];
    for (const [label, unit] of units) {
      if (diff >= unit) return `${Math.floor(diff / unit)}${label}前`;
    }
    return '刚刚';
  }

  function withRelative(seconds) {
    const full = formatTime(seconds);
    const relative = relativeTime(seconds);
    return full && relative ? `${full}（${relative}）` : full;
  }

  function formatDisplayTime(seconds, nowSeconds = Math.floor(Date.now() / 1000)) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return '';
    const diff = nowSeconds - value;
    if (diff >= 0 && diff < 30 * 24 * 60 * 60) {
      const days = Math.floor(diff / (24 * 60 * 60));
      return days < 1 ? '今天' : `${days}天前`;
    }
    return formatTime(value).slice(0, 10);
  }

  function isOlderThanYear(seconds, nowSeconds = Math.floor(Date.now() / 1000)) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return false;
    return nowSeconds - value >= 365 * 24 * 60 * 60;
  }

  function formatMinute(seconds) {
    const full = formatTime(seconds);
    return full ? full.slice(0, 16) : '';
  }

  function getArticleId() {
    const match = location.pathname.match(/^\/p\/(\d+)(?:\/|$)/);
    return match ? match[1] : null;
  }

  function formatQuestionGap(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return '';
    const day = 24 * 60 * 60;
    const year = 365 * day;
    if (value < day) return '当天';
    if (value < 30 * day) return `${Math.max(1, Math.floor(value / day))}天`;
    if (value < year) return `${Math.max(1, Math.floor(value / (30 * day)))}个月`;
    const years = Math.round((value / year) * 10) / 10;
    return `${Number.isInteger(years) ? years.toFixed(0) : years.toFixed(1)}年`;
  }

  function buildDateTimeLine(created, updated, options = {}) {
    const { dotKind = '', dotTitle = '', questionCreated = 0 } = options;
    const line = create('div', 'zhq-datetime');
    if (dotKind) {
      const dot = create('span', `${BAR_CLASS}__dot ${BAR_CLASS}__dot--${dotKind}`);
      if (dotTitle) dot.title = dotTitle;
      line.appendChild(dot);
    }

    const published = create('span', 'zhq-datetime__item');
    published.appendChild(create('span', 'zhq-datetime__label', '发布'));
    const publishedTime = create('time', 'zhq-datetime__value', formatMinute(created));
    publishedTime.dateTime = new Date(created * 1000).toISOString();
    publishedTime.title = `发布时间：${withRelative(created)}`;
    published.appendChild(publishedTime);
    line.appendChild(published);

    if (updated > created) {
      const modified = create('span', 'zhq-datetime__item');
      modified.appendChild(create('span', 'zhq-datetime__label', '修改'));
      const modifiedTime = create('time', 'zhq-datetime__value', formatMinute(updated));
      modifiedTime.dateTime = new Date(updated * 1000).toISOString();
      modifiedTime.title = `最后修改时间：${withRelative(updated)}`;
      modified.appendChild(modifiedTime);
      line.appendChild(modified);
    }

    if (questionCreated > 0 && created > questionCreated) {
      const gap = created - questionCreated;
      const gapItem = create(
        'span',
        `zhq-datetime__item${gap > 365 * 24 * 60 * 60 ? ' zhq-datetime__item--highlight' : ''}`
      );
      gapItem.appendChild(create('span', 'zhq-datetime__label', '距提问'));
      const gapValue = create('span', 'zhq-datetime__value', formatQuestionGap(gap));
      gapValue.title = `提问于 ${withRelative(questionCreated)}，此回答发布于 ${withRelative(created)}`;
      gapItem.appendChild(gapValue);
      line.appendChild(gapItem);
    }
    return line;
  }

  function truncate(text, max) {
    const value = String(text || '').trim();
    if (value.length <= max) return value;
    return `${value.slice(0, max)}…`;
  }

  function readCache(key, ttl) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Number.isFinite(parsed.fetchedAt)) return null;
      if (Date.now() - parsed.fetchedAt > ttl) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function writeCache(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify({ ...data, fetchedAt: Date.now() }));
    } catch (e) {
      /* storage may be unavailable or full */
    }
  }

  function readInitialData(doc = document) {
    const script = doc.getElementById('js-initialData');
    if (!script) return null;
    try {
      return JSON.parse(script.textContent || '');
    } catch (e) {
      return null;
    }
  }

  function readCachedMeta(qid) {
    const cached = readCache(`${META_CACHE_PREFIX}${qid}`, META_CACHE_TTL);
    if (!cached || !cached.meta) return null;
    const meta = cached.meta;
    return {
      created: Math.max(0, Number(meta.created) || 0),
      updated: Math.max(0, Number(meta.updated) || 0),
      answerCount: Math.max(0, Number(meta.answerCount) || 0),
    };
  }

  function writeCachedMeta(qid, meta) {
    if (!qid || !meta) return;
    writeCache(`${META_CACHE_PREFIX}${qid}`, {
      meta: {
        created: Math.max(0, Number(meta.created) || 0),
        updated: Math.max(0, Number(meta.updated) || 0),
        answerCount: Math.max(0, Number(meta.answerCount) || 0),
      },
    });
  }

  function rememberMeta(qid, patch) {
    if (!qid || !patch) return;
    const prev = readCachedMeta(qid) || { created: 0, updated: 0, answerCount: 0 };
    const created = Number(patch.created) > 0 ? Number(patch.created) : prev.created;
    const updatedValue = Number(patch.updated) > 0 ? Number(patch.updated) : 0;
    const updated = updatedValue > 0 ? Math.max(prev.updated || 0, updatedValue) : prev.updated;
    const countValue = Number(patch.answerCount) > 0 ? Number(patch.answerCount) : 0;
    const answerCount = countValue > 0 ? countValue : prev.answerCount;
    writeCachedMeta(qid, { created, updated, answerCount });
  }

  function normalizeAnswer(answer) {
    if (!answer || typeof answer !== 'object') return null;
    const id = String(answer.id || '').trim();
    const createdTime = Number(answer.createdTime != null ? answer.createdTime : answer.created_time);
    const updatedTime = Number(answer.updatedTime != null ? answer.updatedTime : answer.updated_time);
    if (!id || !Number.isFinite(createdTime) || createdTime <= 0) return null;
    const author = answer.author && typeof answer.author === 'object' ? answer.author : {};
    return {
      id,
      createdTime,
      updatedTime: Number.isFinite(updatedTime) && updatedTime > 0 ? updatedTime : createdTime,
      authorName: String(answer.authorName || author.name || '').trim(),
      authorToken: String(answer.authorToken || author.urlToken || author.url_token || '').trim(),
    };
  }

  function readQuestionInfo(qid, doc = document) {
    const data = readInitialData(doc);
    const initialState = data && data.initialState;
    const question = initialState && initialState.entities && initialState.entities.questions
      ? initialState.entities.questions[qid]
      : null;
    if (!question) return null;

    const created = Number(question.created) || 0;
    const updated = Number(question.updatedTime) || 0;
    const answerCount = Math.max(0, Number(question.answerCount) || 0);
    const entitiesAnswers = initialState.entities.answers || {};
    const questionAnswers = initialState.question && initialState.question.answers
      ? initialState.question.answers[qid]
      : null;
    const listedIds = new Set(
      (questionAnswers && Array.isArray(questionAnswers.ids) ? questionAnswers.ids : [])
        .map((item) => item && item.target != null ? String(item.target) : '')
        .filter(Boolean)
    );

    const loaded = [];
    const seen = new Set();
    for (const answer of Object.values(entitiesAnswers)) {
      const normalized = normalizeAnswer(answer);
      if (!normalized || seen.has(normalized.id)) continue;
      const questionRef = answer.question;
      const answerQid = questionRef && typeof questionRef === 'object'
        ? String(questionRef.id || '')
        : questionRef != null ? String(questionRef) : '';
      if (answerQid !== qid && !listedIds.has(normalized.id)) continue;
      seen.add(normalized.id);
      loaded.push(normalized);
    }

    let earliest = null;
    if (answerCount > 0 && loaded.length >= answerCount) {
      for (const answer of loaded) {
        if (!earliest || answer.createdTime < earliest.createdTime) earliest = answer;
      }
    }

    return {
      created,
      updated,
      answerCount,
      loadedCount: loaded.length,
      earliest,
    };
  }

  function parseLogTimestamp(text) {
    const match = String(text || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (!match) return 0;
    const date = new Date(
      Number(match[1]), Number(match[2]) - 1, Number(match[3]),
      Number(match[4]), Number(match[5]), Number(match[6])
    );
    const time = date.getTime();
    return Number.isFinite(time) && time > 0 ? Math.floor(time / 1000) : 0;
  }

  function computeLogUpdatedTime(log) {
    if (!log || !Array.isArray(log.items)) return 0;
    let latest = 0;
    for (const item of log.items) {
      if (!item || /锁定|解锁/.test(item.action || '')) continue;
      const time = parseLogTimestamp(item.time);
      if (time > latest) latest = time;
    }
    return latest;
  }

  function normalizeLogData(raw) {
    if (!raw || !Array.isArray(raw.items)) return null;
    const log = {
      items: raw.items,
      total: Math.max(Number(raw.total) || 0, raw.items.length),
      hasMore: !!raw.hasMore,
    };
    log.updatedTime = Number(raw.updatedTime) || computeLogUpdatedTime(log);
    return log;
  }

  function resetForQuestion(qid) {
    if (state.bar) state.bar.remove();
    state.qid = qid;
    state.info = readQuestionInfo(qid);
    state.bar = null;
    state.log = null;
    state.logOpen = false;
    state.logLoading = false;
    state.logError = '';
    state.first = null;
    state.firstLoading = false;
    state.firstError = '';
    state.noAnswer = false;

    if (!state.info) return;

    rememberMeta(qid, {
      created: state.info.created,
      updated: state.info.updated,
      answerCount: state.info.answerCount,
    });
    state.noAnswer = state.info.answerCount === 0;
    state.first = state.info.earliest || null;
    if (!state.first && !state.noAnswer) {
      const cachedFirst = readCache(`${FIRST_CACHE_PREFIX}${qid}`, FIRST_CACHE_TTL);
      if (cachedFirst && cachedFirst.answer) {
        const answer = normalizeAnswer(cachedFirst.answer);
        if (answer) state.first = answer;
      }
    }

    const cachedLog = normalizeLogData(readCache(`${LOG_CACHE_PREFIX}${qid}`, LOG_CACHE_TTL));
    if (cachedLog) state.log = cachedLog;
  }

  function buildTimeItem(label, seconds, title, modifierClass) {
    const item = create('span', `${BAR_CLASS}__item${modifierClass ? ` ${modifierClass}` : ''}`);
    item.appendChild(create('span', `${BAR_CLASS}__label`, label));
    const time = create('time', `${BAR_CLASS}__value`, formatDisplayTime(seconds));
    time.dateTime = new Date(seconds * 1000).toISOString();
    time.title = title || withRelative(seconds);
    item.appendChild(time);
    return item;
  }

  function buildFirstItem(data, qid, answerCount) {
    const item = create('span', `${BAR_CLASS}__item`);
    item.appendChild(create('span', `${BAR_CLASS}__label`, '首次回答'));

    if (data.noAnswer) {
      item.appendChild(create('span', `${BAR_CLASS}__value ${BAR_CLASS}__value--muted`, '暂无回答'));
      return item;
    }

    if (data.first) {
      const link = create('a', `${BAR_CLASS}__value ${BAR_CLASS}__link`, formatDisplayTime(data.first.createdTime));
      link.href = `/question/${qid}/answer/${data.first.id}`;
      link.title = `首个回答${data.first.authorName ? `（${data.first.authorName}）` : ''}：${withRelative(data.first.createdTime)}${data.first.updatedTime > data.first.createdTime ? `，最后编辑于 ${formatTime(data.first.updatedTime)}` : ''}`;
      item.appendChild(link);
      if (data.first.authorName) {
        const author = create('span', `${BAR_CLASS}__author`, `· ${data.first.authorName}`);
        author.title = data.first.authorName;
        item.appendChild(author);
      }
      return item;
    }

    if (data.firstLoading) {
      item.appendChild(create('span', `${BAR_CLASS}__value ${BAR_CLASS}__value--muted`, '加载中…'));
      return item;
    }

    if (data.firstError) {
      item.appendChild(create('span', `${BAR_CLASS}__error`, data.firstError));
    }
    const button = create('button', `${BAR_CLASS}__btn`, data.firstError ? '重试' : '获取');
    button.type = 'button';
    button.dataset.zhqAction = 'first';
    button.title = answerCount > 0
      ? `共有 ${answerCount} 个回答，点击后按需请求并缓存最早回答`
      : '点击后按需请求并缓存最早回答';
    item.appendChild(button);
    return item;
  }

  function maybeCombineLogDetail(item) {
    const detail = String(item.detail || '').trim();
    const reason = String(item.reason || '').trim();
    if (detail && reason && !detail.includes(reason)) return `${detail}（${reason}）`;
    return detail || reason;
  }

  function buildLogButton(data) {
    const logButton = create('button', `${BAR_CLASS}__btn`);
    logButton.type = 'button';
    logButton.dataset.zhqAction = 'log';
    logButton.setAttribute('aria-expanded', data.logOpen ? 'true' : 'false');
    if (data.logLoading) {
      logButton.textContent = '加载中…';
      logButton.disabled = true;
    } else if (data.logOpen) {
      logButton.textContent = '收起记录';
    } else if (data.log) {
      const total = Math.max(Number(data.log.total) || 0, data.log.items.length);
      logButton.textContent = total ? `更改记录（${total}）` : '更改记录';
    } else {
      logButton.textContent = '更改记录';
    }
    return logButton;
  }

  function buildLogDetails(data, qid) {
    const details = create('div', `${BAR_CLASS}__details`);

    if (data.logLoading) {
      details.appendChild(create('div', `${BAR_CLASS}__log-empty`, '正在加载问题编辑记录…'));
      return details;
    }

    if (data.logError) {
      const line = create('div', `${BAR_CLASS}__footer`);
      line.appendChild(create('span', `${BAR_CLASS}__error`, data.logError));
      const retry = create('button', `${BAR_CLASS}__btn`, '重试');
      retry.type = 'button';
      retry.dataset.zhqAction = 'retry-log';
      line.appendChild(retry);
      details.appendChild(line);
      return details;
    }

    if (!data.log || !Array.isArray(data.log.items) || !data.log.items.length) {
      details.appendChild(create('div', `${BAR_CLASS}__log-empty`, '暂无编辑记录'));
      return details;
    }

    const list = create('ol', `${BAR_CLASS}__log`);
    const visible = data.log.items.slice(0, LOG_DISPLAY_LIMIT);
    for (const item of visible) {
      const row = create('li', `${BAR_CLASS}__log-item`);
      const time = create('time', `${BAR_CLASS}__log-time`, item.time || '');
      if (item.time) time.dateTime = item.time;
      row.appendChild(time);

      const body = create('div', `${BAR_CLASS}__log-body`);
      const head = create('div', `${BAR_CLASS}__log-head`);
      if (item.actor) head.appendChild(create('strong', `${BAR_CLASS}__log-actor`, item.actor));
      head.appendChild(create('span', `${BAR_CLASS}__log-action`, item.action || '修改了问题'));
      body.appendChild(head);

      const fullDetail = maybeCombineLogDetail(item);
      if (fullDetail && fullDetail !== item.action) {
        const detail = create('div', `${BAR_CLASS}__log-detail`, truncate(fullDetail, 140));
        if (fullDetail.length > 140) detail.title = fullDetail;
        body.appendChild(detail);
      }
      row.appendChild(body);
      list.appendChild(row);
    }
    details.appendChild(list);

    const footer = create('div', `${BAR_CLASS}__footer`);
    const total = Math.max(Number(data.log.total) || 0, data.log.items.length);
    const summary = total > visible.length
      ? `显示最近 ${visible.length} 条，共 ${total} 条`
      : `共 ${total} 条记录`;
    footer.appendChild(create('span', '', summary));
    const fullLink = create('a', '', '查看完整问题日志 ↗');
    fullLink.href = `/question/${qid}/log`;
    fullLink.target = '_blank';
    fullLink.rel = 'noopener noreferrer';
    footer.appendChild(fullLink);
    details.appendChild(footer);
    return details;
  }

  function renderInfoBar(bar, data, options) {
    const {
      qid,
      created,
      updated,
      answerCount,
      showUnmodified,
      showFirst = true,
      showLog = true,
      showType = false,
      typeLabel = '',
      createdLabel = '提出',
      createdTitle = '问题提出时间',
    } = options;
    bar.replaceChildren();

    const row = create('div', `${BAR_CLASS}__row`);
    if (showType && typeLabel) {
      row.appendChild(create('span', `${BAR_CLASS}__item ${BAR_CLASS}__type`, typeLabel));
    }
    const oldQuestion = created > 0 && isOlderThanYear(created);
    if (created > 0) {
      row.appendChild(buildTimeItem(
        createdLabel,
        created,
        `${createdTitle}：${withRelative(created)}`,
        oldQuestion ? `${BAR_CLASS}__item--old` : ''
      ));
    }
    if (created > 0 && updated > created) {
      row.appendChild(buildTimeItem('修改', updated, `最后修改时间：${withRelative(updated)}`));
    } else if (created > 0 && showUnmodified) {
      const modified = create('span', `${BAR_CLASS}__item`);
      modified.appendChild(create('span', `${BAR_CLASS}__label`, '修改'));
      modified.appendChild(create('span', `${BAR_CLASS}__value ${BAR_CLASS}__value--muted`, '未修改'));
      row.appendChild(modified);
    }

    if (showFirst) row.appendChild(buildFirstItem(data, qid, answerCount));
    if (showLog) {
      row.appendChild(create('span', `${BAR_CLASS}__spacer`));
      row.appendChild(buildLogButton(data));
    }
    bar.appendChild(row);

    if (showLog && data.logOpen) {
      bar.classList.add(`${BAR_CLASS}--open`);
      bar.appendChild(buildLogDetails(data, qid));
    } else {
      bar.classList.remove(`${BAR_CLASS}--open`);
    }
  }

  function render() {
    if (!state.bar || !state.info) return;
    renderInfoBar(state.bar, state, {
      qid: state.qid,
      created: state.info.created,
      updated: state.info.updated,
      answerCount: state.info.answerCount,
      showUnmodified: true,
    });
  }

  function findInsertAnchor(page) {
    const group = page.querySelector('.QuestionButtonGroup');
    const toolbarRow = group && group.parentElement;
    if (toolbarRow && toolbarRow.parentElement) {
      return { mode: 'after', node: toolbarRow };
    }
    const heading = page.querySelector('h1');
    if (heading && heading.parentElement) {
      return { mode: 'after', node: heading };
    }
    return { mode: 'prepend', node: page };
  }

  function ensureBar() {
    const qid = getQuestionId();
    if (!qid) {
      resetForQuestion(null);
      installStyle();
      return;
    }
    if (state.qid !== qid) resetForQuestion(qid);
    if (!state.info && state.qid === qid) state.info = readQuestionInfo(qid);
    if (!state.info) return;
    installStyle();

    const page = document.querySelector('main .QuestionPage') || document.querySelector('.QuestionPage');
    if (!page) return;

    if (state.bar && state.bar.isConnected && state.bar.getAttribute('data-zhq-qid') === qid) return;

    document.querySelectorAll(DETAIL_BAR_SELECTOR).forEach((node) => {
      if (!state.bar || node !== state.bar || node.getAttribute('data-zhq-qid') !== qid) node.remove();
    });

    const bar = create('div', BAR_CLASS);
    bar.setAttribute('data-zhq-mode', DETAIL_MODE);
    bar.setAttribute('data-zhq-qid', qid);
    bar.addEventListener('click', onBarClick);
    state.bar = bar;
    render();

    const anchor = findInsertAnchor(page);
    if (anchor.mode === 'after') {
      anchor.node.insertAdjacentElement('afterend', bar);
    } else {
      anchor.node.prepend(bar);
    }
  }

  function parseQuestionLogHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const nodes = [...doc.querySelectorAll('#zh-question-log-list-wrap .zm-item')];
    const items = [];
    for (const node of nodes) {
      if (items.length >= LOG_STORE_LIMIT) break;
      const header = node.firstElementChild;
      const actionEl = header ? header.querySelector('.zg-gray-normal') : null;
      const action = actionEl ? actionEl.textContent.replace(/\s+/g, ' ').trim() : '';
      let actor = '';
      if (header) {
        const clone = header.cloneNode(true);
        const clonedAction = clone.querySelector('.zg-gray-normal');
        if (clonedAction) clonedAction.remove();
        actor = clone.textContent.replace(/\s+/g, ' ').trim();
      }
      const detailEl = node.querySelector('.zg-item-log-detail');
      const detail = detailEl ? detailEl.textContent.replace(/\s+/g, ' ').trim() : '';
      const timeEl = node.querySelector('time');
      const time = timeEl ? (timeEl.getAttribute('datetime') || timeEl.textContent || '').trim() : '';
      let reason = '';
      for (const bold of node.querySelectorAll('b')) {
        if (!/修改理由/.test(bold.textContent || '')) continue;
        let reasonText = '';
        for (let sibling = bold.nextSibling; sibling; sibling = sibling.nextSibling) {
          if (sibling.nodeType === 1 && sibling.matches('.zm-item-meta, .zg-item-log-detail')) break;
          reasonText += sibling.textContent || '';
        }
        reason = reasonText.replace(/^[\s:：]+/, '').replace(/\s+/g, ' ').trim();
        break;
      }
      if (!action && !detail && !time) continue;
      items.push({
        actor: truncate(actor, 80),
        action: truncate(action, 80),
        detail: truncate(detail, 300),
        reason: truncate(reason, 200),
        time: truncate(time, 32),
      });
    }
    const parsed = {
      items,
      total: nodes.length,
      hasMore: nodes.length > items.length,
    };
    parsed.updatedTime = computeLogUpdatedTime(parsed);
    return parsed;
  }

  async function loadQuestionLog(qid) {
    const response = await fetch(`/question/${qid}/log`, {
      credentials: 'same-origin',
      headers: { Accept: 'text/html' },
    });
    if (!response.ok) throw new Error(`请求失败（${response.status}）`);
    const html = await response.text();
    const parsed = parseQuestionLogHtml(html);
    if (!parsed.items.length && !html.includes('zh-question-log-list-wrap')) {
      throw new Error('未能读取问题日志');
    }
    return parsed;
  }

  async function fetchAnswerPage(qid, offset) {
    const url = `/api/v4/questions/${qid}/answers?limit=20&offset=${offset}&sort_by=created&include=${FIRST_ANSWER_INCLUDE}`;
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`请求失败（${response.status}）`);
    const json = await response.json();
    if (json && json.error) throw new Error(json.error.message || '接口返回错误');
    const items = json && Array.isArray(json.data) ? json.data : [];
    return items.map(normalizeAnswer).filter(Boolean);
  }

  async function fetchFirstAnswer(qid, answerCount) {
    const pages = new Map();
    async function getPage(offset) {
      const key = String(offset);
      if (pages.has(key)) return pages.get(key);
      const items = await fetchAnswerPage(qid, offset);
      pages.set(key, items);
      return items;
    }

    const start = Math.max(0, Number(answerCount) || 0);
    const startItems = await getPage(start);
    if (start === 0) {
      if (!startItems.length) return null;
    }

    let low = 0;
    let high = null;
    if (start === 0 || startItems.length) {
      low = start;
    } else {
      high = start;
    }

    if (high === null) {
      let step = Math.max(20, Math.ceil(Math.max(start, 20) / 4));
      high = low + step;
      let page = await getPage(high);
      let guard = 0;
      while (page.length) {
        low = high;
        step *= 2;
        high = low + step;
        if (high > 200000 || ++guard > 16) throw new Error('回答数量过多，无法定位首次回答');
        page = await getPage(high);
      }
    } else {
      let page = await getPage(0);
      if (!page.length) return null;
      low = 0;
    }

    while (high - low > 20) {
      const mid = Math.floor((low + high) / 2);
      const page = await getPage(mid);
      if (page.length) low = mid;
      else high = mid;
    }

    const lastItems = await getPage(low);
    if (!lastItems.length) return null;
    let earliest = lastItems[0];
    for (const item of lastItems) {
      if (item.createdTime < earliest.createdTime) earliest = item;
    }
    return earliest;
  }

  async function loadFirstAnswer() {
    if (state.firstLoading || state.noAnswer || !state.qid || !state.info) return;
    const qid = state.qid;
    state.firstError = '';
    if (state.first) {
      render();
      return;
    }
    const cached = readCache(`${FIRST_CACHE_PREFIX}${qid}`, FIRST_CACHE_TTL);
    if (cached && cached.answer) {
      const answer = normalizeAnswer(cached.answer);
      if (answer) {
        if (state.qid === qid) {
          state.first = answer;
          render();
        }
        return;
      }
    }

    state.firstLoading = true;
    render();
    try {
      const answer = await fetchFirstAnswer(qid, state.info.answerCount);
      if (state.qid !== qid) return;
      if (answer) {
        state.first = answer;
        writeCache(`${FIRST_CACHE_PREFIX}${qid}`, { answer });
      } else {
        state.noAnswer = true;
      }
    } catch (e) {
      if (state.qid === qid) state.firstError = e && e.message ? e.message : '获取失败';
    } finally {
      if (state.qid === qid) {
        state.firstLoading = false;
        render();
      }
    }
  }

  function applyLogUpdatedTime(data, log) {
    if (!data || !log || !log.updatedTime) return;
    if (!data.info) {
      if (!data.meta) return;
      if (!data.meta.updated || log.updatedTime > data.meta.updated) data.meta.updated = log.updatedTime;
      return;
    }
    if (!data.info.updated || log.updatedTime > data.info.updated) data.info.updated = log.updatedTime;
  }

  async function ensureLogLoaded() {
    if (!state.qid || !state.info || state.logLoading || state.log) return;
    const qid = state.qid;
    state.logError = '';
    const cached = normalizeLogData(readCache(`${LOG_CACHE_PREFIX}${qid}`, LOG_CACHE_TTL));
    if (cached) {
      state.log = cached;
      applyLogUpdatedTime(state, cached);
      rememberMeta(qid, { updated: cached.updatedTime });
      render();
      return;
    }

    state.logLoading = true;
    render();
    try {
      const log = normalizeLogData(await loadQuestionLog(qid));
      if (state.qid !== qid) return;
      state.log = log;
      applyLogUpdatedTime(state, log);
      writeCache(`${LOG_CACHE_PREFIX}${qid}`, log);
      rememberMeta(qid, { updated: log.updatedTime });
    } catch (e) {
      if (state.qid === qid) state.logError = e && e.message ? e.message : '加载失败';
    } finally {
      if (state.qid === qid) {
        state.logLoading = false;
        render();
      }
    }
  }

  function toggleLog() {
    if (!state.qid || !state.info) return;
    if (state.logOpen) {
      state.logOpen = false;
      render();
      return;
    }
    state.logOpen = true;
    if (state.log) {
      render();
      return;
    }
    ensureLogLoaded();
  }

  function onBarClick(event) {
    const target = event.target && event.target.closest ? event.target.closest('[data-zhq-action]') : null;
    if (!target || !state.bar || !state.bar.contains(target) || target.disabled) return;
    const action = target.dataset.zhqAction;
    if (action === 'first') {
      event.preventDefault();
      loadFirstAnswer();
    } else if (action === 'log') {
      event.preventDefault();
      toggleLog();
    } else if (action === 'retry-log') {
      event.preventDefault();
      state.logError = '';
      state.logOpen = true;
      ensureLogLoaded();
    }
  }

  function getFeedItemFromCard(card) {
    try {
      const key = Object.keys(card).find((name) => name.startsWith('__reactFiber$'));
      if (!key) return null;
      let fiber = card[key];
      for (let depth = 0; fiber && depth < 24; depth++, fiber = fiber.return) {
        const props = fiber.memoizedProps;
        const item = props && props.item;
        if (item && typeof item === 'object') return item;
      }
    } catch (e) {
      /* React internals may be unavailable */
    }
    return null;
  }

  function getFeedCardInfo(item) {
    if (!item || typeof item !== 'object') return null;
    const target = item.target;
    if (!target || typeof target !== 'object') {
      const fallbackId = String(item.id || '').trim();
      if (!fallbackId) return null;
      return {
        kind: 'other',
        typeLabel: '其他',
        key: `o:feed:${fallbackId}`,
        qid: null,
        created: 0,
        updated: 0,
        answerCount: 0,
      };
    }
    if (target.type === 'article') {
      const articleId = String(target.id || '').trim();
      if (!articleId) return null;
      const createdRaw = target.created != null ? target.created : target.createdTime;
      const created = Math.max(0, Number(createdRaw) || 0);
      if (!created) return null;
      return {
        kind: 'article',
        typeLabel: '专栏',
        key: `a:${articleId}`,
        qid: null,
        articleId,
        created,
        updated: 0,
        answerCount: 0,
      };
    }

    if (target.type === 'question' || target.type === 'answer' || target.question) {
      const question = target.type === 'question' ? target : target.question;
      if (!question || typeof question !== 'object') return null;
      const qid = String(question.id || '').trim();
      if (!/^\d+$/.test(qid)) return null;
      const created = Math.max(0, Number(question.created) || 0);
      const updatedRaw = question.updatedTime != null ? question.updatedTime : question.updated_time;
      const updated = Math.max(0, Number(updatedRaw) || 0);
      const countRaw = question.answerCount != null ? question.answerCount : question.answer_count;
      const answerCount = Math.max(0, Number(countRaw) || 0);
      if (!created && !updated) return null;
      return {
        kind: 'question',
        typeLabel: '问题',
        key: qid,
        qid,
        created,
        updated,
        answerCount,
      };
    }

    const targetId = String(target.id || item.id || '').trim();
    if (!targetId) return null;
    const createdRaw = target.created != null
      ? target.created
      : target.createdTime != null
        ? target.createdTime
        : target.updated != null
          ? target.updated
          : target.updatedTime;
    const created = Math.max(0, Number(createdRaw) || 0);
    return {
      kind: 'other',
      typeLabel: '其他',
      key: `o:${target.type || 'item'}:${targetId}`,
      qid: null,
      created,
      updated: 0,
      answerCount: 0,
    };
  }

  function getFeedState(info) {
    const key = info.key;
    let data = feedStates.get(key);
    if (!data) {
      if (info.kind !== 'question') {
        data = {
          key,
          kind: info.kind,
          typeLabel: info.typeLabel || (info.kind === 'article' ? '专栏' : '其他'),
          qid: null,
          meta: {
            created: info.created || 0,
            updated: 0,
            answerCount: 0,
          },
          first: null,
          firstLoading: false,
          firstError: '',
          noAnswer: true,
          log: null,
          logOpen: false,
          logLoading: false,
          logError: '',
        };
      } else {
        const cachedMeta = readCachedMeta(info.qid) || { created: 0, updated: 0, answerCount: 0 };
        data = {
          key,
          kind: 'question',
          typeLabel: '问题',
          qid: info.qid,
          meta: {
            created: info.created || cachedMeta.created || 0,
            updated: info.updated || cachedMeta.updated || 0,
            answerCount: Math.max(info.answerCount || 0, cachedMeta.answerCount || 0),
          },
          first: null,
          firstLoading: false,
          firstError: '',
          noAnswer: false,
          log: null,
          logOpen: false,
          logLoading: false,
          logError: '',
        };
        const cachedFirst = readCache(`${FIRST_CACHE_PREFIX}${info.qid}`, FIRST_CACHE_TTL);
        if (cachedFirst && cachedFirst.answer) {
          const answer = normalizeAnswer(cachedFirst.answer);
          if (answer) data.first = answer;
        }
        const cachedLog = normalizeLogData(readCache(`${LOG_CACHE_PREFIX}${info.qid}`, LOG_CACHE_TTL));
        if (cachedLog) {
          data.log = cachedLog;
          applyLogUpdatedTime(data, cachedLog);
        }
      }
      feedStates.set(key, data);
    } else if (info.kind !== 'question') {
      if (info.created) data.meta.created = info.created;
    } else {
      if (info.created) data.meta.created = info.created;
      if (info.updated && info.updated > data.meta.updated) data.meta.updated = info.updated;
      if (info.answerCount > 0) data.meta.answerCount = Math.max(data.meta.answerCount || 0, info.answerCount);
    }
    return data;
  }

  function renderFeedBar(bar, data) {
    bar.replaceChildren();
    bar.classList.remove(`${BAR_CLASS}--open`);
    const row = create('span', `${BAR_CLASS}__row`);
    const kindClass = data.kind === 'question'
      ? 'question'
      : data.kind === 'article' ? 'article' : 'other';
    const typeLabel = data.typeLabel || (data.kind === 'question' ? '问题' : data.kind === 'article' ? '专栏' : '其他');
    const dot = create('span', `${BAR_CLASS}__dot ${BAR_CLASS}__dot--${kindClass}`);
    dot.title = typeLabel;
    row.appendChild(dot);

    const created = data.meta.created || 0;
    if (created > 0) {
      const old = isOlderThanYear(created);
      const time = create(
        'time',
        `${BAR_CLASS}__value${old ? ` ${BAR_CLASS}__value--old` : ''}`,
        formatDisplayTime(created)
      );
      time.dateTime = new Date(created * 1000).toISOString();
      const timeTitle = data.kind === 'question'
        ? '问题提出时间'
        : data.kind === 'article' ? '文章发布时间' : '发布时间';
      time.title = `${timeTitle}：${withRelative(created)}`;
      row.appendChild(time);
    }
    bar.appendChild(row);
  }

  function renderFeedBars(key) {
    const data = feedStates.get(key);
    if (!data) return;
    document.querySelectorAll(`${FEED_BAR_SELECTOR}[data-zhq-qid="${key}"]`).forEach((bar) => {
      renderFeedBar(bar, data);
    });
  }

  async function loadFeedFirstAnswer(key) {
    const data = feedStates.get(key);
    if (!data || data.kind !== 'question' || data.firstLoading || data.noAnswer) return;
    const qid = data.qid;
    data.firstError = '';
    if (data.first) {
      renderFeedBars(key);
      return;
    }
    const cached = readCache(`${FIRST_CACHE_PREFIX}${qid}`, FIRST_CACHE_TTL);
    if (cached && cached.answer) {
      const answer = normalizeAnswer(cached.answer);
      if (answer) {
        data.first = answer;
        renderFeedBars(key);
        return;
      }
    }

    data.firstLoading = true;
    renderFeedBars(key);
    try {
      const answer = await fetchFirstAnswer(qid, data.meta.answerCount);
      if (feedStates.get(key) !== data) return;
      if (answer) {
        data.first = answer;
        writeCache(`${FIRST_CACHE_PREFIX}${qid}`, { answer });
      } else {
        data.noAnswer = true;
      }
    } catch (e) {
      data.firstError = truncate(e && e.message ? e.message : '获取失败', 60);
    } finally {
      data.firstLoading = false;
      renderFeedBars(key);
    }
  }

  async function ensureFeedLogLoaded(key) {
    const data = feedStates.get(key);
    if (!data || data.kind !== 'question' || data.logLoading || data.log) return;
    const qid = data.qid;
    data.logError = '';
    const cached = normalizeLogData(readCache(`${LOG_CACHE_PREFIX}${qid}`, LOG_CACHE_TTL));
    if (cached) {
      data.log = cached;
      applyLogUpdatedTime(data, cached);
      rememberMeta(qid, { updated: cached.updatedTime });
      renderFeedBars(key);
      return;
    }

    data.logLoading = true;
    renderFeedBars(key);
    try {
      const log = normalizeLogData(await loadQuestionLog(qid));
      if (feedStates.get(key) !== data) return;
      data.log = log;
      applyLogUpdatedTime(data, log);
      writeCache(`${LOG_CACHE_PREFIX}${qid}`, log);
      rememberMeta(qid, {
        created: data.meta.created,
        updated: data.meta.updated,
        answerCount: data.meta.answerCount,
      });
    } catch (e) {
      data.logError = truncate(e && e.message ? e.message : '加载失败', 60);
    } finally {
      data.logLoading = false;
      renderFeedBars(key);
    }
  }

  function toggleFeedLog(key) {
    const data = feedStates.get(key);
    if (!data || data.kind !== 'question') return;
    if (data.logOpen) {
      data.logOpen = false;
      renderFeedBars(key);
      return;
    }
    data.logOpen = true;
    if (data.log) {
      renderFeedBars(key);
      return;
    }
    ensureFeedLogLoaded(key);
  }

  function onFeedBarClick(event) {
    const bar = event.currentTarget;
    const key = bar.getAttribute('data-zhq-qid');
    const data = feedStates.get(key);
    if (!data) return;
    const target = event.target && event.target.closest ? event.target.closest('[data-zhq-action]') : null;
    if (!target || !bar.contains(target) || target.disabled) return;
    const action = target.dataset.zhqAction;
    if (action === 'first') {
      event.preventDefault();
      loadFeedFirstAnswer(key);
    } else if (action === 'log') {
      event.preventDefault();
      toggleFeedLog(key);
    } else if (action === 'retry-log') {
      event.preventDefault();
      data.logError = '';
      data.logOpen = true;
      ensureFeedLogLoaded(key);
    }
  }

  function createFeedBar(card, info) {
    const content = card.querySelector('.Feed .ContentItem, .ContentItem');
    if (!content) return;
    const title = content.querySelector('.ContentItem-title');
    const bar = create('span', `${BAR_CLASS} ${BAR_CLASS}--feed`);
    bar.setAttribute('data-zhq-mode', FEED_MODE);
    bar.setAttribute('data-zhq-qid', info.key);
    renderFeedBar(bar, getFeedState(info));
    const titleLink = title ? title.querySelector('a') : null;
    if (titleLink && titleLink.parentElement) {
      titleLink.insertAdjacentElement('afterend', bar);
    } else if (title && title.parentElement) {
      title.insertAdjacentElement('afterend', bar);
    } else {
      content.prepend(bar);
    }
  }

  function scanFeedCards() {
    const cards = document.querySelectorAll('.Card.TopstoryItem');
    if (!cards.length) return;
    installStyle();
    for (const card of cards) {
      const existing = card.querySelector(FEED_BAR_SELECTOR);
      const info = getFeedCardInfo(getFeedItemFromCard(card));
      if (!info) {
        if (existing) existing.remove();
        continue;
      }
      if (existing && existing.getAttribute('data-zhq-qid') === info.key) continue;
      if (existing) existing.remove();
      createFeedBar(card, info);
    }
  }

  function cleanupFeedBars() {
    document.querySelectorAll(FEED_BAR_SELECTOR).forEach((node) => node.remove());
  }

  function scanAnswerBars() {
    const items = document.querySelectorAll('main .AnswerItem');
    if (!items.length) return;
    installStyle();
    const questionCreated = state.info && state.info.created ? state.info.created : 0;
    for (const item of items) {
      if (item.closest('.Card.TopstoryItem')) continue;
      const createdMeta = item.querySelector(':scope > meta[itemprop="dateCreated"]')
        || item.querySelector('meta[itemprop="dateCreated"]');
      const modifiedMeta = item.querySelector(':scope > meta[itemprop="dateModified"]')
        || item.querySelector('meta[itemprop="dateModified"]');
      const created = Date.parse(createdMeta ? (createdMeta.getAttribute('content') || '') : '') / 1000;
      if (!Number.isFinite(created) || created <= 0) continue;
      const modified = Date.parse(modifiedMeta ? (modifiedMeta.getAttribute('content') || '') : '') / 1000;
      const updated = Number.isFinite(modified) && modified > 0 ? modified : created;
      const signature = `${created}:${updated}:${questionCreated}`;
      const existing = item.querySelector('.zhq-answer-info');
      if (existing && existing.getAttribute('data-zhq-signature') === signature) continue;
      if (existing) existing.remove();

      const line = buildDateTimeLine(created, updated, { questionCreated });
      line.classList.add('zhq-answer-info');
      line.setAttribute('data-zhq-signature', signature);
      const head = item.querySelector('.ContentItem-meta .AuthorInfo-head');
      const name = head ? head.querySelector('.AuthorInfo-name') : null;
      if (name && name.parentElement) {
        name.insertAdjacentElement('afterend', line);
      } else if (head) {
        head.appendChild(line);
      } else {
        const meta = item.querySelector(':scope > .ContentItem-meta');
        if (meta && meta.parentElement === item) item.insertBefore(line, meta);
        else item.prepend(line);
      }
    }
  }

  function readArticleInfo() {
    const articleId = getArticleId();
    if (!articleId) return null;
    const data = readInitialData();
    const initialState = data && data.initialState;
    const entities = initialState && initialState.entities;
    const article = entities && entities.articles ? entities.articles[articleId] : null;
    if (!article) return null;
    const created = Math.max(0, Number(article.created) || 0);
    const updatedRaw = article.updated != null ? article.updated : article.updatedTime;
    const updated = Math.max(0, Number(updatedRaw) || 0);
    if (!created) return null;
    return {
      articleId,
      created,
      updated: updated > 0 ? updated : created,
    };
  }

  function ensureArticleInfo() {
    const info = readArticleInfo();
    if (!info) return;
    const header = document.querySelector('article.Post-Main header.Post-Header, header.Post-Header');
    if (!header) return;
    installStyle();
    const signature = `${info.articleId}:${info.created}:${info.updated}`;
    const existing = header.querySelector(':scope > .zhq-article-info');
    if (existing && existing.getAttribute('data-zhq-signature') === signature) return;
    if (existing) existing.remove();

    const line = buildDateTimeLine(info.created, info.updated, {
      dotKind: 'article',
      dotTitle: '专栏',
    });
    line.classList.add('zhq-article-info');
    line.setAttribute('data-zhq-signature', signature);
    header.prepend(line);
  }

  let retryTimer = null;
  function tick() {
    const qid = getQuestionId();
    if (qid) {
      cleanupFeedBars();
      ensureBar();
      scanAnswerBars();
      return;
    }
    if (getArticleId()) {
      cleanupFeedBars();
      if (state.qid || state.bar) resetForQuestion(null);
      document.querySelectorAll(DETAIL_BAR_SELECTOR).forEach((node) => node.remove());
      ensureArticleInfo();
      return;
    }
    if (state.qid || state.bar) resetForQuestion(null);
    document.querySelectorAll(DETAIL_BAR_SELECTOR).forEach((node) => node.remove());
    scanFeedCards();
  }

  window.__zhihuQuestionInfoLoaded = true;
  window.__zhihuQuestionInfoDestroy = () => {
    try {
      if (retryTimer) clearInterval(retryTimer);
      if (state.bar) state.bar.remove();
      document.querySelectorAll(BAR_SELECTOR).forEach((node) => node.remove());
      feedStates.clear();
      const style = document.getElementById(STYLE_ID);
      if (style) style.remove();
    } finally {
      delete window.__zhihuQuestionInfoLoaded;
      delete window.__zhihuQuestionInfoDestroy;
    }
  };

  installStyle();
  tick();
  retryTimer = setInterval(tick, 1000);
  window.addEventListener('popstate', tick);
})();
