/* ============ 艾尔德里奇 · 策划台 v2 ============ */

const $ = (sel) => document.querySelector(sel);

/* 离线单文件模式：数据由 window.__OFFLINE_DATA__ 注入（file:// 双击也能看） */
const OFFLINE = (typeof window !== 'undefined' && window.__OFFLINE_DATA__) || null;

const state = {
  manifest: null,
  currentFile: null,
  filter: ''
};

/* ---------------- 图标映射 ---------------- */

const ICONS = {
  'README': '🏛️',
  '01': '📜', '02': '🗺️', '03': '📈', '04': '⚔️', '05': '🛡️',
  '06': '🐲', '07': '🧙', '08': '🏰', '09': '💰', '10': '🔧',
  '11': '📅', '12': '🏗️', '13': '🌾', '14': '🎯', '15': '📦',
  '16': '🏆', '17': '🖥️', '18': '🎨', '19': '📊', '20': '📋'
};

function iconFor(doc) {
  if (doc.kind === 'report') return '📋';
  if (doc.kind === 'csv') return doc.file.endsWith('.yml') ? '⚙️' : '📄';
  const id = doc.id || '';
  if (id.startsWith('00-START')) return '🚩';
  if (id.startsWith('00-')) return '📌';
  if (id === 'README') return ICONS['README'];
  const m = id.match(/^(\d\d)/);
  if (m && ICONS[m[1]]) return ICONS[m[1]];
  return '📘';
}

/* ---------------- 启动 ---------------- */

async function boot() {
  try {
    if (OFFLINE) {
      state.manifest = OFFLINE.manifest;
    } else {
      const res = await fetch('/api/manifest');
      state.manifest = await res.json();
    }
  } catch (err) {
    $('#content').innerHTML =
      '<div class="empty">无法连接服务。<br>请先运行：node 工具/文档预览/server.js<br>或双击打开「大纲-离线版.html」</div>';
    return;
  }

  renderGlobal();
  renderStageBar();
  renderSidebar();
  renderBoard();
  bindChrome();

  const fromHash = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
  if (fromHash) openDoc(fromHash);
  else renderOverview();
}

/* ---------------- 顶栏 ---------------- */

function renderGlobal() {
  const s = state.manifest.stats;
  const ver = state.manifest.version || '0.1';
  const pill = document.getElementById('verPill');
  if (pill) pill.textContent = 'v' + ver;

  const ring = $('#globalRing');
  ring.style.setProperty('--p', s.overallPct);
  $('#globalPct').textContent = s.overallPct + '%';
  $('#taskDone').textContent = s.doneTasks + ' / ' + s.totalTasks;

  $('#stats').innerHTML = [
    ['文档', s.docCount + ' 份'],
    ['数据表', s.csvCount + ' 张'],
    ['总字数', (s.totalHanzi / 10000).toFixed(1) + ' 万'],
    ['服务端', s.serverRunning ? '运行中' : '待启动']
  ].map(([k, v]) => `<div class="stat"><b>${v}</b><small>${k}</small></div>`).join('');
}

/* ---------------- 阶段条 ---------------- */

function renderStageBar() {
  const bar = $('#stageBar');
  bar.innerHTML = state.manifest.stages.map((st) => `
    <div class="stage-chip" data-stage="${st.id}">
      <div class="sc-top">
        <span class="sc-name">${st.id} · ${st.name}</span>
        <span class="sc-pct">${st.pct}%</span>
      </div>
      <div class="bar"><i style="width:${st.pct}%"></i></div>
    </div>
  `).join('');

  bar.querySelectorAll('.stage-chip').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.stage;
      bar.querySelectorAll('.stage-chip').forEach((x) => x.classList.remove('active'));
      el.classList.add('active');
      const card = document.querySelector(`.stage-card[data-stage="${id}"]`);
      if (card) {
        card.classList.remove('collapsed');
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
}

/* ---------------- 侧栏 ---------------- */

function renderSidebar() {
  const list = $('#docList');
  const docs = state.manifest.docs;

  const docGroups = [
    { title: '卷一 · 世界与战斗', min: 1, max: 6 },
    { title: '卷二 · 系统与运营', min: 7, max: 12 },
    { title: '卷三 · 生活与实现', min: 13, max: 20 },
    { title: '卷四 · 内容与地图', min: 21, max: 29 }
  ];

  function item(d) {
    const hasNum = d.kind === 'doc' && /^\d/.test(d.file) && d.order < 900;
    const num = hasNum ? String(d.order).padStart(2, '0') : '';
    const short = d.kind === 'doc' ? d.title.replace(/^\d+\s*·\s*/, '') : d.title;
    const hanzi = d.hanzi ? (d.hanzi > 999 ? (d.hanzi / 1000).toFixed(1) + 'k' : d.hanzi) : '';
    return `<div class="doc-item" data-file="${encodeURIComponent(d.file)}" title="${escapeHtml(d.title)}">
      <span class="ico">${iconFor(d)}</span>
      ${num ? `<span class="num">${num}</span>` : ''}
      <span class="label">${escapeHtml(short)}</span>
      ${hanzi ? `<span class="hanzi">${hanzi}</span>` : ''}
    </div>`;
  }

  let html = '';
  for (const g of docGroups) {
    const items = docs.filter((d) => d.kind === 'doc' && (d.id === 'README' ? false : (d.order >= g.min && d.order <= g.max)));
    if (!items.length) continue;
    html += `<div class="group-title">${g.title} · ${items.length}</div>` + items.map(item).join('');
  }

  const intro = docs.filter((d) => d.kind === 'doc' && (d.id === 'README' || (d.order === 0 && /^\d/.test(d.file))));
  intro.sort((a, b) => {
    const rank = (d) => (d.id.startsWith('00-START') ? 0 : (d.id === 'README' ? 1 : 2));
    return (rank(a) - rank(b)) || a.file.localeCompare(b.file);
  });
  if (intro.length) {
    html = `<div class="group-title">导读 · 先看这里 · ${intro.length}</div>` + intro.map(item).join('') + html;
  }

  const others = docs.filter((d) => d.kind === 'csv' || d.kind === 'report');
  if (others.length) {
    html += `<div class="group-title">附录 · 数据表与报告 · ${others.length}</div>` + others.map(item).join('');
  }

  list.innerHTML = html;

  list.querySelectorAll('.doc-item').forEach((el) => {
    el.addEventListener('click', () => {
      openDoc(decodeURIComponent(el.dataset.file));
      if (window.innerWidth <= 1024) closeSidebar();
    });
  });

  applyFilter();
}

function applyFilter() {
  const q = state.filter.trim().toLowerCase();
  $('#docList').querySelectorAll('.doc-item').forEach((el) => {
    const text = el.textContent.toLowerCase();
    el.style.display = (!q || text.includes(q)) ? '' : 'none';
  });
}

/* ---------------- 看板 ---------------- */

function renderBoard() {
  const body = $('#boardBody');
  body.innerHTML = state.manifest.stages.map((st) => `
    <div class="stage-card" data-stage="${st.id}">
      <div class="sc-head">
        <span class="sc-id">${st.id}</span>
        <span class="sc-title">${st.name}</span>
        <span class="sc-count">${st.done}/${st.total}</span>
      </div>
      <div class="sc-bar"><i style="width:${st.pct}%"></i></div>
      <div class="sc-desc">${st.desc}</div>
      <div class="sc-tasks">
        ${st.tasks.map((t) => `
          <div class="task-row ${t.done ? 'done' : ''}">
            <span class="dot">${t.done ? '✓' : ''}</span>
            <span>${t.name}</span>
          </div>`).join('')}
      </div>
    </div>
  `).join('');

  body.querySelectorAll('.sc-head').forEach((el) => {
    el.addEventListener('click', () => {
      el.parentElement.classList.toggle('collapsed');
    });
  });
}

/* ---------------- 概览页 ---------------- */

function renderOverview() {
  const s = state.manifest.stats;
  const stages = state.manifest.stages;
  const docs = state.manifest.docs.filter((d) => d.kind === 'doc');

  state.currentFile = null;
  location.hash = '';

  document.querySelectorAll('.doc-item').forEach((el) => el.classList.remove('active'));

  const kpis = [
    { ico: '📜', val: s.docCount, unit: '份', label: '策划文档' },
    { ico: '📊', val: s.csvCount, unit: '张', label: '数据表' },
    { ico: '✍️', val: (s.totalHanzi / 10000).toFixed(1), unit: '万', label: '汉字总量' },
    { ico: '✅', val: s.doneTasks + '/' + s.totalTasks, unit: '', label: '任务完成' },
    { ico: '⚙️', val: (s.pluginCount != null ? s.pluginCount : 0), unit: '个', label: '自研插件' },
    { ico: '🎯', val: s.overallPct + '%', unit: '', label: '总进度' }
  ];

  const html = `
    <div class="overview">
      <div class="hero">
        <h1>艾尔德里奇</h1>
        <div class="sub">ElderReach · 中世纪大世界 MMORPG</div>
        <div class="line">一张可以从海岸走到龙脊的大陆。开放世界探索 + 区域特产经济 + 分层装备驱动 + 阵营 PVP + 生活模拟。</div>
        <div class="hero-actions">
          <button class="hero-btn primary" data-file="00-START-从这里开始.md">🚩 从这里开始</button>
          <button class="hero-btn" data-file="29-大纲审阅与制作规划.md">📐 施工路线图</button>
        </div>
      </div>

      <div class="start-cta" data-file="00-START-从这里开始.md">
        <div class="cta-ico">🚩</div>
        <div class="cta-body">
          <div class="cta-kicker">不知道从哪开始？ · 当前阶段：P1 运行基线</div>
          <div class="cta-title">现在做：启用 MythicMobs，先让 85 只怪能刷</div>
          <div class="cta-sub">这一页写清：现在在哪一步 / 下一步具体命令 / 做到什么算完</div>
        </div>
        <div class="cta-go">打开施工总图 →</div>
      </div>

      <div class="kpi-grid">
        ${kpis.map((k) => `
          <div class="kpi">
            <span class="k-ico">${k.ico}</span>
            <div class="k-val">${k.val}${k.unit ? `<small>${k.unit}</small>` : ''}</div>
            <div class="k-label">${k.label}</div>
          </div>`).join('')}
      </div>

      <div class="section-title">开发阶段</div>
      <div class="stage-cards">
        ${stages.map((st) => `
          <div class="stage-card-lg">
            <div class="s-head">
              <span class="s-id">${st.id}</span>
              <span class="s-name">${st.name}</span>
              <span class="s-pct">${st.pct}%</span>
            </div>
            <div class="s-bar"><i style="width:${st.pct}%"></i></div>
            <div class="s-desc">${st.desc}</div>
            <div class="s-tasks">${st.done} / ${st.total} 项已达成</div>
          </div>`).join('')}
      </div>

      <div class="section-title">策划文档</div>
      <div class="doc-grid">
        ${docs.map((d) => `
          <div class="doc-card" data-file="${encodeURIComponent(d.file)}">
            <span class="d-ico">${iconFor(d)}</span>
            <div class="d-body">
              <div class="d-title">${d.title}</div>
              <div class="d-meta">${d.hanzi.toLocaleString()} 字 · ${d.lines} 行</div>
            </div>
          </div>`).join('')}
      </div>
    </div>`;

  const content = $('#content');
  content.innerHTML = html;
  content.scrollTop = 0;

  content.querySelectorAll('.doc-card, .start-cta, .hero-btn').forEach((el) => {
    el.addEventListener('click', () => openDoc(decodeURIComponent(el.dataset.file)));
  });
}

/* ---------------- 文档渲染 ---------------- */

async function openDoc(file) {
  if (!file) return;

  const idx = state.manifest.docs.findIndex((d) => d.file === file);

  let data;
  try {
    if (OFFLINE) {
      data = { path: file, content: (OFFLINE.contents && OFFLINE.contents[file]) || '' };
    } else {
      const url = idx >= 0
        ? '/api/doc?i=' + idx
        : '/api/doc?path=' + encodeURIComponent(file);
      const res = await fetch(url);
      data = await res.json();
    }
  } catch (err) {
    $('#content').innerHTML = '<div class="empty">读取失败</div>';
    return;
  }

  if (data.error) {
    $('#content').innerHTML = `<div class="empty">找不到文档：${file}</div>`;
    return;
  }

  state.currentFile = file;
  location.hash = '#/' + encodeURIComponent(file);

  document.querySelectorAll('.doc-item').forEach((el) => {
    const f = decodeURIComponent(el.dataset.file);
    el.classList.toggle('active', f === file);
  });

  const meta = state.manifest.docs.find((d) => d.file === file) || {};
  const isCsv = file.endsWith('.csv') || file.endsWith('.yml');
  const title = (meta.title || file).replace(/^#\s*/, '');
  const icon = iconFor(meta);

  const head = `
    <div class="doc-head">
      <div class="crumb">${file.includes('/') ? '数据表' : '策划文档'} · ${icon}</div>
      <h1>${escapeHtml(title)}</h1>
      <div class="meta">
        <span>${file}</span>
        ${meta.hanzi ? `<span>${meta.hanzi.toLocaleString()} 字</span>` : ''}
        ${meta.lines ? `<span>${meta.lines} 行</span>` : ''}
        <span>${(meta.size / 1024).toFixed(1)} KB</span>
      </div>
    </div>`;

  const content = $('#content');

  if (isCsv) {
    const rows = data.content.split('\n');
    content.innerHTML = `<div class="reader">${head}
      <div class="prose"><p>共 ${rows.length - 1} 行数据。本文件是数值真源，修改后需重跑 <code>validate_all.ps1</code> 与对应 <code>export_*.ps1</code>。</p></div>
      <pre class="code" data-lang="${file.split('.').pop()}"><code>${escapeHtml(data.content)}</code></pre>
    </div>`;
  } else {
    let html = window.MarkdownLite.parse(data.content);
    // 去掉与文档头重复的首个 H1
    html = html.replace(/^\s*<h1>[\s\S]*?<\/h1>\s*/, '');
    content.innerHTML = `<div class="reader">${head}<div class="prose">${html}</div></div>`;
  }

  content.querySelectorAll('[data-link]').forEach((a) => {
    const href = a.getAttribute('data-link');
    if (/^https?:/i.test(href)) {
      a.setAttribute('href', href);
      a.setAttribute('target', '_blank');
      return;
    }
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const cleaned = href.replace(/^\.\//, '');
      const found = state.manifest.docs.find(
        (d) => d.file === cleaned || d.file === cleaned + '.md' ||
               d.id === cleaned.replace(/\.md$/, '')
      );
      if (found) openDoc(found.file);
    });
  });

  content.scrollTop = 0;
}

/* ---------------- 杂项 ---------------- */

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function openSidebar() {
  document.querySelector('.layout').classList.remove('side-collapsed');
}
function closeSidebar() {
  document.querySelector('.layout').classList.add('side-collapsed');
}

function bindChrome() {
  $('#search').addEventListener('input', (e) => {
    state.filter = e.target.value;
    applyFilter();
  });

  var openBtn = document.getElementById('openSidebar');
  if (openBtn) openBtn.addEventListener('click', openSidebar);
  var toggleBtn = document.getElementById('toggleSidebar');
  if (toggleBtn) toggleBtn.addEventListener('click', closeSidebar);
  var homeBtn = document.getElementById('sideHome');
  if (homeBtn) homeBtn.addEventListener('click', () => {
    renderOverview();
    if (window.innerWidth <= 1024) closeSidebar();
  });

  $('#toggleBoard').addEventListener('click', () => {
    const layout = document.querySelector('.layout');
    layout.classList.toggle('board-collapsed');
    $('#toggleBoard').textContent = layout.classList.contains('board-collapsed') ? '‹' : '›';
  });

  // 点 logo 回概览
  document.querySelector('.brand').addEventListener('click', () => {
    document.querySelector('.brand').style.cursor = 'pointer';
    renderOverview();
  });

  window.addEventListener('hashchange', () => {
    const file = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
    if (!file) { renderOverview(); return; }
    if (file !== state.currentFile) openDoc(file);
  });
}

document.addEventListener('DOMContentLoaded', boot);
