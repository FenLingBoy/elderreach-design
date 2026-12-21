/**
 * 艾尔德里奇 · 大纲预览服务
 * 零依赖 Node 静态服务 + 自动进度扫描
 *
 * 启动:  node 工具/文档预览/server.js [port] [--open]
 *   · 端口被占用会自动往后找（8080 → 8765 …）
 *   · --open 会自动打开浏览器
 * 访问:  http://127.0.0.1:<port>
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const { exec } = require('child_process');

const ARGS = process.argv.slice(2);
const AUTO_OPEN = ARGS.includes('--open');
const POS_ARG = ARGS.find(a => /^\d+$/.test(a));
const WANT_PORT = parseInt(POS_ARG || process.env.PORT || '8765', 10);
const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', '..');
const PUBLIC = path.join(HERE, 'public');
const DOCS = path.join(ROOT, '策划书');
const DATA = path.join(DOCS, '数据表');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

/* ---------------- 工具 ---------------- */

function safeRead(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; }
}

function exists(p) {
  try { fs.accessSync(p); return true; } catch (e) { return false; }
}

function countHanzi(s) {
  const m = s.match(/[\u4e00-\u9fff]/g);
  return m ? m.length : 0;
}

function projectVersion() {
  try {
    const v = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
    return v.split(/\s+/)[0] || '0.1';
  } catch (e) { return '0.1'; }
}

/* ---------------- 文档索引 ---------------- */

function listDocs() {
  const docs = [];
  if (!exists(DOCS)) return docs;

  for (const f of fs.readdirSync(DOCS)) {
    if (!f.endsWith('.md')) continue;
    const full = path.join(DOCS, f);
    const txt = safeRead(full) || '';
    const lines = txt.split('\n');
    const titleLine = lines.find(l => l.startsWith('# ')) || '';
    docs.push({
      id: f.replace(/\.md$/, ''),
      file: f,
      title: titleLine.replace(/^#\s*/, '').trim() || f.replace(/\.md$/, ''),
      order: parseInt((f.match(/^(\d+)/) || [0, 999])[1], 10),
      hanzi: countHanzi(txt),
      lines: lines.length,
      size: Buffer.byteLength(txt, 'utf8'),
      kind: 'doc'
    });
  }

  // 数据表
  if (exists(DATA)) {
    for (const f of fs.readdirSync(DATA)) {
      const full = path.join(DATA, f);
      const txt = safeRead(full) || '';
      const kind = f.endsWith('.md') ? 'report' : (/\.(csv|ya?ml)$/i.test(f) ? 'csv' : 'doc');
      docs.push({
        id: '数据表/' + f,
        file: '数据表/' + f,
        title: f,
        order: 900,
        hanzi: countHanzi(txt),
        lines: txt.split('\n').length,
        size: Buffer.byteLength(txt, 'utf8'),
        kind
      });
    }
  }

  docs.sort((a, b) => (a.order - b.order) || a.file.localeCompare(b.file));
  return docs;
}

/* ---------------- 阶段进度 ----------------
 * 每个任务 = 一条可自动判定的完成条件。
 * 判定全部基于文件系统事实，不手工填状态。
 */

function fileTask(label, relPath, minBytes = 1) {
  return () => {
    const p = path.join(ROOT, relPath);
    if (!exists(p)) return false;
    try { return fs.statSync(p).size >= minBytes; } catch (e) { return false; }
  };
}

function dirHasTask(label, relPath, ext) {
  return () => {
    const p = path.join(ROOT, relPath);
    if (!exists(p)) return false;
    return walkHas(p, ext, 0);
  };
}

function walkHas(dir, ext, depth) {
  if (depth > 8) return false;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return false; }
  for (const e of entries) {
    if (e.isDirectory()) {
      if (walkHas(path.join(dir, e.name), ext, depth + 1)) return true;
    } else if (!ext || e.name.endsWith(ext)) {
      return true;
    }
  }
  return false;
}

function grepTask(relPath, regex) {
  return () => {
    const txt = safeRead(path.join(ROOT, relPath));
    if (!txt) return false;
    return regex.test(txt);
  };
}

const STAGES = [
  {
    id: 'S1',
    name: '策划设计',
    desc: '世界观、地图、节奏、战斗、装备、经济、技术、运营 —— 31 份文档',
    tasks: [
      { name: '01 总纲与设计守则', check: fileTask('', '策划书/01-总纲-世界观与设计守则.md', 3000) },
      { name: '02 世界地图与十区域', check: fileTask('', '策划书/02-世界地图与区域规划.md', 10000) },
      { name: '03 等级节奏与经验曲线', check: fileTask('', '策划书/03-等级节奏与经验曲线.md', 3000) },
      { name: '04 战斗数值框架', check: fileTask('', '策划书/04-战斗数值框架.md', 3000) },
      { name: '05 装备与品质体系', check: fileTask('', '策划书/05-装备武器与品质体系.md', 3000) },
      { name: '06 怪物与 BOSS 图鉴', check: fileTask('', '策划书/06-怪物与BOSS图鉴.md', 20000) },
      { name: '07 NPC 与任务剧情', check: fileTask('', '策划书/07-NPC与任务剧情线.md', 20000) },
      { name: '08 玩法系统', check: fileTask('', '策划书/08-玩法系统-副本-PVP-生活技能.md', 20000) },
      { name: '09 经济与商业化', check: fileTask('', '策划书/09-经济系统与商业化设计.md', 3000) },
      { name: '11 运营与版本路线', check: fileTask('', '策划书/11-运营节奏与版本路线.md', 20000) },
      { name: '13 生活模拟（种田/养殖/钓鱼）', check: fileTask('', '策划书/13-生活模拟与成长玩法.md', 15000) },
      { name: '14 新手引导与任务系统', check: fileTask('', '策划书/14-新手引导与任务系统.md', 10000) },
      { name: '15 掉落与材料体系', check: fileTask('', '策划书/15-掉落与材料体系.md', 15000) },
      { name: '16 任务奖励与产出总表', check: fileTask('', '策划书/16-任务奖励与产出总表.md', 15000) },
      { name: '17 UI 菜单与场景（LumenMenu）', check: fileTask('', '策划书/17-UI菜单与场景设计.md', 8000) },
      { name: '18 表现层（材质/模型/音效）', check: fileTask('', '策划书/18-表现层设计-材质模型音效.md', 12000) },
      { name: '19 数据字典与导出链', check: fileTask('', '策划书/19-数据字典与导出链.md', 6000) },
      { name: '20 开发任务书', check: fileTask('', '策划书/20-开发任务书.md', 8000) },
      { name: '21 内容词典（上）货币·材料·消耗品', check: fileTask('', '策划书/21-内容词典（上）货币·材料·消耗品.md', 20000) },
      { name: '22 内容词典（下）装备·区域·玩法', check: fileTask('', '策划书/22-内容词典（下）装备·区域·玩法.md', 20000) },
      { name: '23 经济运营手册', check: fileTask('', '策划书/23-经济运营手册.md', 8000) },
      { name: '24 区域地图设计（坐标蓝图）', check: fileTask('', '策划书/24-区域地图设计.md', 8000) },
      { name: '24 刷怪点坐标表', check: fileTask('', '策划书/数据表/24-刷怪点坐标.csv', 1000) },
      { name: '24 刷怪点配置生成', check: fileTask('', '配置导出/mythicmobs/Spawners/er_spawners.yml', 1000) },
      { name: '25 开场体验与引导前缀', check: fileTask('', '策划书/25-开场体验与引导前缀.md', 6000) },
      { name: '26 区域总览与阶段划分', check: fileTask('', '策划书/26-区域总览与阶段划分.md', 6000) },
      { name: '27 区域解锁规划', check: fileTask('', '策划书/27-区域解锁规划.md', 6000) },
      { name: '28 目标推进系统', check: fileTask('', '策划书/28-目标推进系统.md', 6000) },
      { name: '29 大纲审阅与制作规划', check: fileTask('', '策划书/29-大纲审阅与制作规划.md', 3000) }
    ]
  },
  {
    id: 'S2',
    name: '数值数据',
    desc: 'CSV 单一数值来源 + 自动校验',
    tasks: [
      { name: '02 区域表', check: fileTask('', '策划书/数据表/02-区域表.csv', 500) },
      { name: '03 经验表（60 级）', check: fileTask('', '策划书/数据表/03-经验表.csv', 1000) },
      { name: '05 装备表（120 行）', check: fileTask('', '策划书/数据表/05-装备表.csv', 2000) },
      { name: '06 怪物总表（85 只）', check: fileTask('', '策划书/数据表/06-怪物总表.csv', 8000) },
      { name: '09 付费点表', check: fileTask('', '策划书/数据表/09-付费点表.csv', 800) },
      { name: '数值校验报告无越界', check: grepTask('策划书/数据表/99-数值校验报告.md', /TTK 越界：\*\*0\*\*/) },
      { name: '怪兽解析脚本', check: fileTask('', '工具/build_mob_csv.ps1', 500) },
      { name: '平衡校验脚本', check: fileTask('', '工具/balance_check.ps1', 500) }
    ]
  },
  {
    id: 'S3',
    name: '原创架构',
    desc: '自研插件体系 + LumenMenu(UI) / CraftEngine(材质) / MythicMobs(怪物) 四底座',
    tasks: [
      { name: '架构总设计文档', check: fileTask('', '策划书/12-原创插件架构设计.md', 5000) },
      { name: '模块依赖与通信约定', check: grepTask('策划书/12-原创插件架构设计.md', /Service API|事件总线|模块依赖/) },
      { name: '数据层设计（YAML + SQLite）', check: grepTask('策划书/12-原创插件架构设计.md', /SQLite|数据层/) },
      { name: 'ER-Core 源码', check: fileTask('', '插件源码/ER-Core/src/main/java/com/elderreach/core/ERCore.java', 1000) },
      { name: 'ER-Core 编译产物', check: dirHasTask('', '服务端/plugins', '.jar') }
    ]
  },
  {
    id: 'S4',
    name: '核心插件',
    desc: '战斗引擎 / 装备 / 怪物配置 / 区域规则 / 任务 / 副本 / 经济',
    tasks: [
      { name: 'ER-Combat 战斗结算引擎', check: dirHasTask('', '插件源码/ER-Combat/src/main/java', '.java') },
      { name: 'ER-Items 装备词条系统', check: dirHasTask('', '插件源码/ER-Items/src/main/java', '.java') },
      { name: 'MythicMobs 怪物配置（85 只）', check: dirHasTask('', '配置导出/mythicmobs/Mobs', '.yml') },
      { name: 'ER-Zone 区域与 PVP 规则', check: dirHasTask('', '插件源码/ER-Zone/src/main/java', '.java') },
      { name: 'ER-Quest 任务系统', check: dirHasTask('', '插件源码/ER-Quest/src/main/java', '.java') },
      { name: 'ER-Economy 经济与拍卖行', check: dirHasTask('', '插件源码/ER-Economy/src/main/java', '.java') },
      { name: 'ER-Dungeon 副本实例', check: dirHasTask('', '插件源码/ER-Dungeon/src/main/java', '.java') }
    ]
  },
  {
    id: 'S5',
    name: '世界内容',
    desc: '地图设计 → 坐标蓝图 → 刷怪点 → 开场体验',
    tasks: [
      { name: '24 区域地图设计（坐标蓝图）', check: fileTask('', '策划书/24-区域地图设计.md', 8000) },
      { name: '24 刷怪点坐标表（61 个点）', check: fileTask('', '策划书/数据表/24-刷怪点坐标.csv', 1000) },
      { name: '25 开场体验与引导前缀', check: fileTask('', '策划书/25-开场体验与引导前缀.md', 6000) },
      { name: '晨汐湾世界存档', check: dirHasTask('', '服务端/world_dawnharbor', null) },
      { name: 'MythicMobs 怪物配置（85 只）', check: dirHasTask('', '配置导出/mythicmobs/Mobs', '.yml') },
      { name: 'MythicMobs 刷怪点配置', check: fileTask('', '配置导出/mythicmobs/Spawners/er_spawners.yml', 1000) },
      { name: 'MythicMobs 已安装到服务端', check: dirHasTask('', '服务端/plugins/MythicMobs', null) },
      { name: '前 3 区任务配置', check: dirHasTask('', '服务端/plugins/ER-Quest/quests', '.yml') }
    ]
  },
  {
    id: 'S6',
    name: '开服就绪',
    desc: '压测、备份、反作弊、上线清单',
    tasks: [
      { name: '服务端目录骨架', check: fileTask('', '服务端/server.properties', 100) },
      { name: '启动脚本', check: fileTask('', '服务端/start.bat', 100) },
      { name: '服务端成功启动过', check: fileTask('', '服务端/logs/latest.log', 1000) },
      { name: '自动备份脚本', check: fileTask('', '工具/backup.ps1', 100) },
      { name: '压测记录', check: fileTask('', '开发日志/压测记录.md', 100) }
    ]
  }
];

function scanProgress() {
  return STAGES.map(stage => {
    const items = stage.tasks.map(t => {
      let done = false;
      try { done = !!t.check(); } catch (e) { done = false; }
      return { name: t.name, done };
    });
    const doneCount = items.filter(i => i.done).length;
    const pct = items.length ? Math.round(doneCount / items.length * 100) : 0;
    return {
      id: stage.id,
      name: stage.name,
      desc: stage.desc,
      done: doneCount,
      total: items.length,
      pct,
      tasks: items
    };
  });
}

function projectStats() {
  const docs = listDocs();
  const docOnly = docs.filter(d => d.kind !== 'csv');
  const totalHanzi = docs.reduce((a, d) => a + d.hanzi, 0);
  const stages = scanProgress();
  const allTasks = stages.flatMap(s => s.tasks);
  const doneTasks = allTasks.filter(t => t.done).length;

  // 服务端状态
  let serverRunning = false;
  try {
    const log = safeRead(path.join(ROOT, '服务端', 'logs', 'latest.log'));
    if (log) {
      const tail = log.slice(-4000);
      serverRunning = /Done \(|For help/.test(tail) && !/Stopping server/.test(tail.split('Done (').pop() || '');
    }
  } catch (e) { /* ignore */ }

  let pluginCount = 0;
  try {
    const pdir = path.join(ROOT, '服务端', 'plugins');
    if (exists(pdir)) pluginCount = fs.readdirSync(pdir).filter(f => f.endsWith('.jar') && /^ER-/.test(f)).length;
  } catch (e) { /* ignore */ }

  return {
    docCount: docs.filter(d => d.kind === 'doc').length,
    csvCount: docs.filter(d => d.kind === 'csv').length,
    reportCount: docs.filter(d => d.kind === 'report').length,
    totalHanzi,
    totalTasks: allTasks.length,
    doneTasks,
    overallPct: allTasks.length ? Math.round(doneTasks / allTasks.length * 100) : 0,
    pluginCount,
    serverRunning,
    generatedAt: new Date().toISOString()
  };
}

/* ---------------- 路由 ---------------- */

function sendJSON(res, obj, code = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function serveStatic(res, filePath) {
  if (!exists(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(filePath).pipe(res);
}

function start(port, tries = 0) {
  const srv = http.createServer({ maxHeaderSize: 262144, keepAliveTimeout: 60000 }, handleRequest);
  srv.once('error', (err) => {
    if (err && err.code === 'EADDRINUSE' && tries < 20) {
      const next = port + 1;
      console.log('  端口 ' + port + ' 被占用，尝试 ' + next + ' …');
      start(next, tries + 1);
    } else {
      console.error('启动失败: ' + (err && err.message));
      process.exit(1);
    }
  });
  srv.listen(port, '127.0.0.1', () => {
    const actual = srv.address().port;
    console.log('');
    console.log('  艾尔德里奇 · 大纲预览台  v0.1');
    console.log('  --------------------------------------------------');
    console.log('  地址:  http://127.0.0.1:' + actual);
    console.log('  根目录: ' + ROOT);
    console.log('  文档:  ' + DOCS);
    console.log('  --------------------------------------------------');
    console.log('  Ctrl+C 停止');
    console.log('');
    fs.writeFileSync(path.join(HERE, 'runtime.json'), JSON.stringify({ port: actual, url: 'http://127.0.0.1:' + actual, startedAt: new Date().toISOString() }, null, 2), 'utf8');
    if (AUTO_OPEN) {
      const cmd = process.platform === 'win32'
        ? 'start "" "http://127.0.0.1:' + actual + '"'
        : (process.platform === 'darwin' ? 'open' : 'xdg-open') + ' "http://127.0.0.1:' + actual + '"';
      try { exec(cmd); } catch (e) { /* 打不开就算了 */ }
    }
  });
}

function handleRequest(req, res) {
  const u = url.parse(req.url, true);
  let pathname = u.pathname;
  try { pathname = decodeURIComponent(u.pathname); } catch (e) { /* 保留原样，避免畸形转义导致 400 */ }

  if (pathname === '/api/manifest') {
    return sendJSON(res, { version: projectVersion(), docs: listDocs(), stages: scanProgress(), stats: projectStats() });
  }

  if (pathname === '/api/doc') {
    // 优先用索引（纯 ASCII，避免中文路径在不同浏览器/代理下报 400）
    let rel = null;
    if (u.query.i !== undefined) {
      const idx = parseInt(u.query.i, 10);
      const docs = listDocs();
      if (!Number.isNaN(idx) && idx >= 0 && idx < docs.length) rel = docs[idx].file;
    }
    if (!rel && u.query.path) {
      try { rel = decodeURIComponent(u.query.path); } catch (e) { rel = u.query.path; }
    }
    if (!rel || rel.includes('..')) return sendJSON(res, { error: 'bad path' }, 400);
    const full = path.join(DOCS, rel);
    const txt = safeRead(full);
    if (txt === null) return sendJSON(res, { error: 'not found', path: rel }, 404);
    return sendJSON(res, { path: rel, content: txt });
  }

  // 静态
  let target = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.join(PUBLIC, target);
  if (!filePath.startsWith(PUBLIC)) {
    res.writeHead(403); res.end('403'); return;
  }
  serveStatic(res, filePath);
}

if (require.main === module) {
  start(WANT_PORT);
}

module.exports = { listDocs, scanProgress, projectStats, ROOT, DOCS };
