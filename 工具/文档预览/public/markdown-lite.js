/*!
 * MarkdownLite —— 零依赖 Markdown 渲染器
 * 只支持策划书实际用到的语法：标题/表格/代码块/列表/引用/分隔线/行内格式
 * 目标：表格必须完美，因为 80% 的文档内容是表格
 */
(function (global) {
  'use strict';

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inline(s) {
    // 行内代码先保护
    const codes = [];
    s = s.replace(/`([^`]+)`/g, function (_, c) {
      codes.push(c);
      return '\u0000CODE' + (codes.length - 1) + '\u0000';
    });

    s = esc(s);

    // 链接 [text](url)
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, t, href) {
      return '<a href="#" data-link="' + href + '">' + t + '</a>';
    });
    // 裸 URL
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, function (_, p, u) {
      return p + '<a href="' + u + '" target="_blank" rel="noreferrer">' + u + '</a>';
    });
    // 粗体 / 斜体 / 删除线
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');

    // 还原行内代码
    s = s.replace(/\u0000CODE(\d+)\u0000/g, function (_, i) {
      return '<code>' + esc(codes[+i]) + '</code>';
    });
    return s;
  }

  function splitRow(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    // 允许单元格内出现 \| 转义
    const cells = [];
    let cur = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
      if (ch === '|') { cells.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    cells.push(cur.trim());
    return cells;
  }

  function isTableSeparator(line) {
    return /^\s*\|?[\s:\-|]+\|[\s:\-|]*$/.test(line) && line.indexOf('-') >= 0;
  }

  function alignOf(sepCell) {
    const t = sepCell.trim();
    const left = t.startsWith(':');
    const right = t.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return '';
  }

  function parse(src) {
    const lines = String(src).replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // 代码块
      if (/^\s*```/.test(line)) {
        const lang = line.replace(/^\s*```/, '').trim();
        const buf = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        out.push('<pre class="code" data-lang="' + esc(lang || 'text') + '"><code>' +
          esc(buf.join('\n')) + '</code></pre>');
        continue;
      }

      // 空行
      if (/^\s*$/.test(line)) { i++; continue; }

      // 分隔线
      if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
        out.push('<hr>');
        i++;
        continue;
      }

      // 标题
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        const lv = h[1].length;
        out.push('<h' + lv + '>' + inline(h[2]) + '</h' + lv + '>');
        i++;
        continue;
      }

      // 表格
      if (line.indexOf('|') >= 0 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        const head = splitRow(line);
        const sep = splitRow(lines[i + 1]);
        const aligns = sep.map(alignOf);
        i += 2;
        const body = [];
        while (i < lines.length && lines[i].indexOf('|') >= 0 && lines[i].trim() !== '') {
          body.push(splitRow(lines[i]));
          i++;
        }
        let html = '<div class="table-wrap"><table><thead><tr>';
        head.forEach((c, idx) => {
          const a = aligns[idx] ? ' style="text-align:' + aligns[idx] + '"' : '';
          html += '<th' + a + '>' + inline(c) + '</th>';
        });
        html += '</tr></thead><tbody>';
        body.forEach(row => {
          html += '<tr>';
          for (let c = 0; c < head.length; c++) {
            const a = aligns[c] ? ' style="text-align:' + aligns[c] + '"' : '';
            html += '<td' + a + '>' + inline(row[c] === undefined ? '' : row[c]) + '</td>';
          }
          html += '</tr>';
        });
        html += '</tbody></table></div>';
        out.push(html);
        continue;
      }

      // 引用
      if (/^\s*>/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push('<blockquote>' + parse(buf.join('\n')) + '</blockquote>');
        continue;
      }

      // 任务列表
      if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
          const m = lines[i].match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
          const checked = m[1].toLowerCase() === 'x';
          buf.push('<li class="task ' + (checked ? 'done' : '') + '">' +
            '<span class="box">' + (checked ? '✓' : '') + '</span>' +
            inline(m[2]) + '</li>');
          i++;
        }
        out.push('<ul class="tasklist">' + buf.join('') + '</ul>');
        continue;
      }

      // 无序列表
      if (/^\s*[-*+]\s+/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]) &&
               !/^\s*[-*]\s+\[[ xX]\]/.test(lines[i])) {
          buf.push('<li>' + inline(lines[i].replace(/^\s*[-*+]\s+/, '')) + '</li>');
          i++;
        }
        out.push('<ul>' + buf.join('') + '</ul>');
        continue;
      }

      // 有序列表
      if (/^\s*\d+\.\s+/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          buf.push('<li>' + inline(lines[i].replace(/^\s*\d+\.\s+/, '')) + '</li>');
          i++;
        }
        out.push('<ol>' + buf.join('') + '</ol>');
        continue;
      }

      // 段落
      const buf = [];
      while (i < lines.length &&
             !/^\s*$/.test(lines[i]) &&
             !/^\s*(#{1,6})\s/.test(lines[i]) &&
             !/^\s*```/.test(lines[i]) &&
             !/^\s*>/.test(lines[i]) &&
             !/^\s*(---|\*\*\*|___)\s*$/.test(lines[i]) &&
             !/^\s*[-*+]\s/.test(lines[i]) &&
             !/^\s*\d+\.\s/.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      if (buf.length) out.push('<p>' + inline(buf.join(' ')) + '</p>');
    }

    return out.join('\n');
  }

  global.MarkdownLite = { parse, inline };

})(window);
