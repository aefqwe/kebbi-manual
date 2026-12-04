const fs = require('fs');
const path = require('path');

const docsDir = path.join(__dirname, 'docs');

const chaptersMeta = [
  {
    id: 'ch1',
    title: '第一章 認識凱比與 Roflow',
    badge: 'Chapter 01',
    icon: '🤖',
    desc: '了解凱比在日照中心的輔助角色、Roflow 圖形化設計工具，以及與內建功能的差異。',
    folder: 'ch1'
  },
  {
    id: 'ch2',
    title: '第二章 開始使用凱比',
    badge: 'Chapter 02',
    icon: '⚙️',
    desc: '機身硬體元件與狀態燈判讀、開機連網步驟、基本手勢操作與日常故障排查。',
    folder: 'ch2'
  },
  {
    id: 'ch3',
    title: '第三章 開始使用 Roflow',
    badge: 'Chapter 03',
    icon: '🧩',
    desc: 'Roflow 專案準備與執行、課程模板套用、AI 生成 Prompt 規範與模組設計指引。',
    folder: 'ch3'
  },
  {
    id: 'ch4',
    title: '第四章 常見問題',
    badge: 'Chapter 04',
    icon: '💡',
    desc: '彙整現場最常遇到的無聲音、連線中斷、動作卡住等排障對策與快速排除表。',
    folder: 'ch4'
  }
];

// Lightweight, robust Markdown to HTML converter
function markdownToHtml(md) {
  // Strip frontmatter and carriage returns
  let cleanMd = md.replace(/\r/g, '').replace(/^---[\s\S]*?---\s*/, '').trim();

  // Strip initial # Title if present (as section title is displayed by reader)
  cleanMd = cleanMd.replace(/^#\s+[^\n]+\n+/, '');

  const lines = cleanMd.split('\n');
  const output = [];
  let inTable = false;
  let tableRows = [];
  let inCallout = false;
  let calloutType = '';
  let calloutTitle = '';
  let calloutLines = [];
  let inList = false;
  let listType = '';
  let listItems = [];

  function flushList() {
    if (!inList) return;
    const tag = listType === 'ol' ? 'ol' : 'ul';
    const itemsHtml = listItems.map(item => `<li>${formatInline(item)}</li>`).join('');
    output.push(`<${tag}>${itemsHtml}</${tag}>`);
    inList = false;
    listItems = [];
  }

  function flushTable() {
    if (!inTable || tableRows.length === 0) return;
    let html = '<div class="table-responsive"><table>';
    
    // Header
    const headerCols = tableRows[0];
    html += '<thead><tr>';
    headerCols.forEach(col => {
      html += `<th>${formatInline(col)}</th>`;
    });
    html += '</tr></thead>';

    // Body
    if (tableRows.length > 1) {
      html += '<tbody>';
      for (let i = 1; i < tableRows.length; i++) {
        html += '<tr>';
        const row = tableRows[i];
        for (let j = 0; j < headerCols.length; j++) {
          const cell = row[j] !== undefined ? row[j] : '';
          html += `<td>${formatInline(cell)}</td>`;
        }
        html += '</tr>';
      }
      html += '</tbody>';
    }
    html += '</table></div>';
    output.push(html);
    inTable = false;
    tableRows = [];
  }

  function flushCallout() {
    if (!inCallout) return;
    const isWarn = calloutType === 'warning';
    const isTip = calloutType === 'tip';
    const themeKey = isWarn ? 'amber' : (isTip ? 'mint' : 'sky');
    const iconKey = isWarn ? 'warning' : (isTip ? 'bulb' : 'info');
    const iconSvg = isWarn
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>'
      : (isTip
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>');
    const content = calloutLines.map(l => formatInline(l)).join('<br>');
    output.push(`
      <div class="callout-box" data-callout-theme="${themeKey}" data-callout-icon="${iconKey}">
        <div class="callout-title"><span class="callout-icon" contenteditable="false" title="點擊切換圖示或樣式">${iconSvg}</span><span class="callout-title-text">${calloutTitle || '提示'}</span></div>
        <div class="callout-content">${content}</div>
      </div>
    `);
    inCallout = false;
    calloutLines = [];
  }

  function formatInline(text) {
    if (!text) return '';
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      // convert safe <br> back
      .replace(/&lt;br\s*\/?&gt;/gi, '<br>');
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    // Callout handling
    if (line.startsWith(':::')) {
      if (inCallout) {
        flushCallout();
      } else {
        flushList();
        flushTable();
        const parts = line.slice(3).trim().split(/\s+/);
        calloutType = parts[0] || 'info';
        calloutTitle = parts.slice(1).join(' ') || (calloutType === 'warning' ? '注意' : '提示');
        inCallout = true;
        calloutLines = [];
      }
      continue;
    }
    if (inCallout) {
      calloutLines.push(rawLine);
      continue;
    }

    // Table handling
    if (line.startsWith('|') && line.endsWith('|')) {
      flushList();
      const cells = line.slice(1, -1).split('|').map(c => c.trim());
      // Skip separator line e.g. | :--- | :--- |
      if (cells.every(c => /^:?-+:?$/.test(c))) {
        continue;
      }
      inTable = true;
      tableRows.push(cells);
      continue;
    } else if (inTable) {
      flushTable();
    }

    // Empty line
    if (!line) {
      flushList();
      continue;
    }

    // Headers
    if (line.startsWith('### ')) {
      flushList();
      output.push(`<h3>${formatInline(line.slice(4))}</h3>`);
      continue;
    }
    if (line.startsWith('## ')) {
      flushList();
      output.push(`<h2>${formatInline(line.slice(3))}</h2>`);
      continue;
    }
    if (line.startsWith('# ')) {
      flushList();
      output.push(`<h1>${formatInline(line.slice(2))}</h1>`);
      continue;
    }

    // Unordered List
    if (/^[-*]\s+/.test(line)) {
      if (!inList || listType !== 'ul') {
        flushList();
        inList = true;
        listType = 'ul';
      }
      listItems.push(line.replace(/^[-*]\s+/, ''));
      continue;
    }

    // Ordered List
    if (/^\d+\.\s+/.test(line)) {
      if (!inList || listType !== 'ol') {
        flushList();
        inList = true;
        listType = 'ol';
      }
      listItems.push(line.replace(/^\d+\.\s+/, ''));
      continue;
    }

    flushList();

    // Normal paragraph
    output.push(`<p>${formatInline(line)}</p>`);
  }

  flushList();
  flushTable();
  flushCallout();

  return output.join('\n');
}

// Read and build data
const manualData = [];

for (const ch of chaptersMeta) {
  const chFolder = path.join(docsDir, ch.folder);
  if (!fs.existsSync(chFolder)) continue;

  const files = fs.readdirSync(chFolder)
    .filter(f => f.endsWith('.md'))
    .sort((a, b) => {
      const getNum = f => {
        const m = f.match(/(\d+)[-_](\d+)/);
        return m ? parseInt(m[1]) * 100 + parseInt(m[2]) : 999;
      };
      return getNum(a) - getNum(b);
    });

  const sections = [];

  for (const file of files) {
    const fullPath = path.join(chFolder, file);
    const content = fs.readFileSync(fullPath, 'utf8');

    // Extract title from frontmatter or heading
    let title = file.replace('.md', '');
    const titleMatch = content.match(/title:\s*"([^"]+)"/) || content.match(/title:\s*([^\n\r]+)/);
    if (titleMatch) {
      title = titleMatch[1].trim();
    } else {
      const h1Match = content.match(/^#\s+([^\n]+)/m);
      if (h1Match) title = h1Match[1].trim();
    }

    const secId = file.replace('.md', '');

    // ---- Three-level support: split on "## X.Y.Z 標題" headings ----
    const body = content.replace(/\r/g, '').replace(/^---[\s\S]*?---\s*/, '').trim().replace(/^#\s+[^\n]+\n+/, '');
    const bodyLines = body.split('\n');
    const subRe = /^##\s+(\d+\.\d+\.\d+)\s+(.+)$/;
    const introLines = [];
    const subsections = [];
    let currentSub = null;
    for (const line of bodyLines) {
      const m = line.trim().match(subRe);
      if (m) {
        currentSub = { num: m[1], title: `${m[1]} ${m[2].trim()}`, lines: [] };
        subsections.push(currentSub);
      } else if (currentSub) {
        currentSub.lines.push(line);
      } else {
        introLines.push(line);
      }
    }

    const html = markdownToHtml(introLines.join('\n'));

    sections.push({
      id: secId,
      title: title,
      contentHtml: html,
      subsections: subsections.map(s => ({
        id: s.num.replace(/\./g, '-'),
        title: s.title,
        contentHtml: markdownToHtml(s.lines.join('\n'))
      }))
    });
  }

  manualData.push({
    id: ch.id,
    title: ch.title,
    badge: ch.badge,
    icon: ch.icon,
    desc: ch.desc,
    sections: sections
  });
}

// Write to docs-data.js
const docsDataContent = `// Automatically generated by build-data.js
window.DEFAULT_MANUAL_DATA = ${JSON.stringify(manualData, null, 2)};
`;

fs.writeFileSync(path.join(__dirname, 'docs-data.js'), docsDataContent, 'utf8');
console.log(`Successfully generated docs-data.js with ${manualData.length} chapters and ${manualData.reduce((acc, c) => acc + c.sections.length, 0)} sections.`);

// Generate index-template.js for 100% offline standalone single-file export
try {
  const indexHtmlPath = path.join(__dirname, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    const indexContent = fs.readFileSync(indexHtmlPath, 'utf8');
    // Safely escape script closing tag in JSON string
    const safeJson = JSON.stringify(indexContent).replace(/<\/script>/gi, '<\\/script>');
    const indexTemplateJs = `// Automatically generated by build-data.js
window.INDEX_TEMPLATE = ${safeJson};
`;
    fs.writeFileSync(path.join(__dirname, 'index-template.js'), indexTemplateJs, 'utf8');
    console.log('Successfully generated index-template.js for standalone offline export.');
  }
} catch (e) {
  console.error('index-template.js generation notice:', e.message);
}

// Sync files to docs/public/ for VitePress compatibility
try {
  const publicDir = path.join(docsDir, 'public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }
  
  const filesToSync = ['docs-data.js', 'index-template.js', 'editor.html', 'editor.js'];
  for (const filename of filesToSync) {
    const src = path.join(__dirname, filename);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(publicDir, filename));
    }
  }
  console.log('Successfully synced assets to docs/public/');
} catch (e) {
  console.error('Public sync notice:', e.message);
}
