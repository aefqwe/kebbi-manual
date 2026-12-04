/**
 * 凱比機器人教育訓練手冊 · 視覺化管理後台與權限匯出器邏輯
 * 
 * 核心功能：
 * 1. 階層樹狀管理（章節/小節之增刪改、上下排序、三態勾選框聯動）
 * 2. 所見即所得（WYSIWYG）富文本編輯器（格式化、排版、提示框、表格）
 * 3. 圖片貼上與上傳：使用 Canvas 自動等比縮放並轉為 Base64 Data URL 內嵌
 * 4. 深度安全隔離（Security Deep Filter）：未勾選篇章永久自資料物件中剃除
 * 5. 單檔離線 HTML 一鍵匯出：支援離線雙擊執行，無任何外部 CDN 依賴
 * 6. 狀態備份與還原：支援 JSON 備份檔與已匯出 HTML 雙向匯入
 */

document.addEventListener('DOMContentLoaded', () => {
  // --------------------------------------------------------------------------
  // 1. 資料模型初始化 (深拷貝預設手冊資料)
  // --------------------------------------------------------------------------
  let manualData = [];
  if (window.DEFAULT_MANUAL_DATA && Array.isArray(window.DEFAULT_MANUAL_DATA)) {
    manualData = JSON.parse(JSON.stringify(window.DEFAULT_MANUAL_DATA));
  }

  // 確保每一項都有 checked 狀態（預設全選）
  manualData.forEach(chapter => {
    if (chapter.checked === undefined) chapter.checked = true;
    (chapter.sections || []).forEach(sec => {
      if (sec.checked === undefined) sec.checked = true;
    });
  });

  // 當前選中的章節與小節 ID
  let activeChapterId = manualData[0]?.id || null;
  let activeSectionId = manualData[0]?.sections?.[0]?.id || null;

  // --------------------------------------------------------------------------
  // 2. DOM 元素快取
  // --------------------------------------------------------------------------
  const treeContainer = document.getElementById('tree-container');
  const selectionCounter = document.getElementById('selection-counter');
  const btnToggleAllCheck = document.getElementById('btn-toggle-all-check');
  const btnAddChapter = document.getElementById('btn-add-chapter');
  
  const activeSecTitleInput = document.getElementById('active-sec-title');
  const richEditor = document.getElementById('rich-editor');
  const btnSaveCurrent = document.getElementById('btn-save-current');
  const saveStatusText = document.getElementById('save-status-text');

  const fileImportInput = document.getElementById('file-import-input');
  const btnImportFile = document.getElementById('btn-import-file');
  const btnBackupJson = document.getElementById('btn-backup-json');
  const btnPreviewModal = document.getElementById('btn-preview-modal');
  const btnExportHtml = document.getElementById('btn-export-html');

  const imageUploadInput = document.getElementById('image-upload-input');
  const btnUploadImage = document.getElementById('btn-upload-image');

  const exportModal = document.getElementById('export-modal');
  const btnCloseExportModal = document.getElementById('btn-close-export-modal');
  const btnCancelExport = document.getElementById('btn-cancel-export');
  const btnConfirmExport = document.getElementById('btn-confirm-export');
  const exportFilenameInput = document.getElementById('export-filename');
  const exportSummaryText = document.getElementById('export-summary-text');

  // --------------------------------------------------------------------------
  // 3. 初始化介面
  // --------------------------------------------------------------------------
  renderTree();
  loadActiveSectionContent();
  initWysiwygToolbar();
  initImagePasteHandler();

  // --------------------------------------------------------------------------
  // 4. 左側階層目錄樹渲染（支援三態勾選框、編輯、排序、刪除）
  // --------------------------------------------------------------------------
  function renderTree() {
    treeContainer.innerHTML = '';
    let totalSections = 0;
    let checkedSections = 0;

    manualData.forEach((chapter, chIdx) => {
      const chCard = document.createElement('div');
      chCard.className = 'tree-chapter-card';

      // 章節標頭列
      const chRow = document.createElement('div');
      chRow.className = 'chapter-row';

      // 章節勾選框 (三態 Checkbox)
      const chCheckbox = document.createElement('input');
      chCheckbox.type = 'checkbox';
      chCheckbox.className = 'chapter-checkbox';

      const chSecs = chapter.sections || [];
      const checkedCount = chSecs.filter(s => s.checked).length;
      totalSections += chSecs.length;
      checkedSections += checkedCount;

      if (checkedCount === 0) {
        chCheckbox.checked = false;
        chCheckbox.indeterminate = false;
        chapter.checked = false;
      } else if (checkedCount === chSecs.length) {
        chCheckbox.checked = true;
        chCheckbox.indeterminate = false;
        chapter.checked = true;
      } else {
        chCheckbox.checked = false;
        chCheckbox.indeterminate = true;
        chapter.checked = false;
      }

      chCheckbox.addEventListener('change', () => {
        const newState = chCheckbox.checked;
        chapter.checked = newState;
        chSecs.forEach(s => (s.checked = newState));
        renderTree();
      });

      // 章節名稱輸入框 (可直接行內重新命名)
      const chNameInput = document.createElement('input');
      chNameInput.type = 'text';
      chNameInput.className = 'chapter-name-input';
      chNameInput.value = chapter.title;
      chNameInput.title = '點擊修改大章節名稱';
      chNameInput.addEventListener('change', (e) => {
        chapter.title = e.target.value.trim() || '未命名章節';
      });

      // 章節動作按鈕 (新增小節、上移、下移、刪除)
      const chActions = document.createElement('div');
      chActions.className = 'item-actions';
      chActions.innerHTML = `
        <button class="btn-icon btn-add-sec" title="在此章節新增小節">➕</button>
        <button class="btn-icon btn-move-up-ch" title="上移大章">▲</button>
        <button class="btn-icon btn-move-down-ch" title="下移大章">▼</button>
        <button class="btn-icon btn-del-ch" title="刪除整個大章節" style="color: #ef4444;">🗑️</button>
      `;

      chActions.querySelector('.btn-add-sec').addEventListener('click', (e) => {
        e.stopPropagation();
        const newSecNum = chapter.sections.length + 1;
        const newSecId = `${chapter.id.replace('ch', '')}-${newSecNum}`;
        chapter.sections.push({
          id: newSecId,
          title: `${newSecId} 新增小節`,
          contentHtml: '<p>請在此撰寫小節內容...</p>',
          checked: true
        });
        activeChapterId = chapter.id;
        activeSectionId = newSecId;
        renderTree();
        loadActiveSectionContent();
      });

      chActions.querySelector('.btn-move-up-ch').addEventListener('click', (e) => {
        e.stopPropagation();
        if (chIdx > 0) {
          const temp = manualData[chIdx];
          manualData[chIdx] = manualData[chIdx - 1];
          manualData[chIdx - 1] = temp;
          renderTree();
        }
      });

      chActions.querySelector('.btn-move-down-ch').addEventListener('click', (e) => {
        e.stopPropagation();
        if (chIdx < manualData.length - 1) {
          const temp = manualData[chIdx];
          manualData[chIdx] = manualData[chIdx + 1];
          manualData[chIdx + 1] = temp;
          renderTree();
        }
      });

      chActions.querySelector('.btn-del-ch').addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm(`確定要刪除「${chapter.title}」及其所有小節嗎？`)) {
          manualData.splice(chIdx, 1);
          if (activeChapterId === chapter.id) {
            activeChapterId = manualData[0]?.id || null;
            activeSectionId = manualData[0]?.sections?.[0]?.id || null;
          }
          renderTree();
          loadActiveSectionContent();
        }
      });

      chRow.appendChild(chCheckbox);
      chRow.appendChild(chNameInput);
      chRow.appendChild(chActions);
      chCard.appendChild(chRow);

      // 小節列表
      const secUl = document.createElement('ul');
      secUl.className = 'section-list';

      chSecs.forEach((sec, sIdx) => {
        const secRow = document.createElement('li');
        secRow.className = 'section-row';
        if (chapter.id === activeChapterId && sec.id === activeSectionId) {
          secRow.classList.add('active');
        }

        const secCheckbox = document.createElement('input');
        secCheckbox.type = 'checkbox';
        secCheckbox.className = 'section-checkbox';
        secCheckbox.checked = !!sec.checked;
        secCheckbox.addEventListener('change', (e) => {
          e.stopPropagation();
          sec.checked = secCheckbox.checked;
          renderTree();
        });

        const secNameInput = document.createElement('input');
        secNameInput.type = 'text';
        secNameInput.className = 'section-name-input';
        secNameInput.value = sec.title;
        secNameInput.title = '點擊修改小節名稱';
        secNameInput.addEventListener('change', (e) => {
          sec.title = e.target.value.trim() || '未命名小節';
          if (chapter.id === activeChapterId && sec.id === activeSectionId) {
            activeSecTitleInput.value = sec.title;
          }
        });

        const secActions = document.createElement('div');
        secActions.className = 'item-actions';
        secActions.innerHTML = `
          <button class="btn-icon btn-move-up-sec" title="上移小節">▲</button>
          <button class="btn-icon btn-move-down-sec" title="下移小節">▼</button>
          <button class="btn-icon btn-del-sec" title="刪除小節" style="color: #ef4444;">✕</button>
        `;

        secActions.querySelector('.btn-move-up-sec').addEventListener('click', (e) => {
          e.stopPropagation();
          if (sIdx > 0) {
            const temp = chSecs[sIdx];
            chSecs[sIdx] = chSecs[sIdx - 1];
            chSecs[sIdx - 1] = temp;
            renderTree();
          }
        });

        secActions.querySelector('.btn-move-down-sec').addEventListener('click', (e) => {
          e.stopPropagation();
          if (sIdx < chSecs.length - 1) {
            const temp = chSecs[sIdx];
            chSecs[sIdx] = chSecs[sIdx + 1];
            chSecs[sIdx + 1] = temp;
            renderTree();
          }
        });

        secActions.querySelector('.btn-del-sec').addEventListener('click', (e) => {
          e.stopPropagation();
          if (confirm(`確定要刪除「${sec.title}」嗎？`)) {
            chSecs.splice(sIdx, 1);
            if (activeChapterId === chapter.id && activeSectionId === sec.id) {
              activeSectionId = chSecs[0]?.id || null;
            }
            renderTree();
            loadActiveSectionContent();
          }
        });

        // 點擊小節列載入內容
        secRow.addEventListener('click', (e) => {
          if (e.target !== secCheckbox && !e.target.classList.contains('btn-icon') && e.target !== secNameInput) {
            saveCurrentSectionContent();
            activeChapterId = chapter.id;
            activeSectionId = sec.id;
            renderTree();
            loadActiveSectionContent();
          }
        });

        secRow.appendChild(secCheckbox);
        secRow.appendChild(secNameInput);
        secRow.appendChild(secActions);
        secUl.appendChild(secRow);
      });

      chCard.appendChild(secUl);
      treeContainer.appendChild(chCard);
    });

    // 更新授權計數狀態
    selectionCounter.textContent = `(已選 ${checkedSections}/${totalSections} 節)`;
  }

  // ➕ 新增大章節
  btnAddChapter.addEventListener('click', () => {
    const nextNum = manualData.length + 1;
    const nextId = `ch${nextNum}`;
    manualData.push({
      id: nextId,
      title: `第${nextNum}章 新章節`,
      badge: `Chapter 0${nextNum}`,
      icon: '📄',
      desc: '請在此輸入章節簡介...',
      checked: true,
      sections: [
        {
          id: `${nextNum}-1`,
          title: `${nextNum}.1 第一小節`,
          contentHtml: '<p>請在此撰寫小節內容...</p>',
          checked: true
        }
      ]
    });
    activeChapterId = nextId;
    activeSectionId = `${nextNum}-1`;
    renderTree();
    loadActiveSectionContent();
  });

  // 全選 / 取消全選切換
  btnToggleAllCheck.addEventListener('click', () => {
    const allChecked = manualData.every(c => (c.sections || []).every(s => s.checked));
    const targetState = !allChecked;
    manualData.forEach(c => {
      c.checked = targetState;
      (c.sections || []).forEach(s => (s.checked = targetState));
    });
    renderTree();
  });

  // --------------------------------------------------------------------------
  // 5. 編輯器內容載入與儲存
  // --------------------------------------------------------------------------
  function getActiveSection() {
    const chapter = manualData.find(c => c.id === activeChapterId);
    if (!chapter) return null;
    return (chapter.sections || []).find(s => s.id === activeSectionId) || null;
  }

  function loadActiveSectionContent() {
    const sec = getActiveSection();
    if (sec) {
      activeSecTitleInput.value = sec.title || '';
      richEditor.innerHTML = sec.contentHtml || '';
      activeSecTitleInput.disabled = false;
      richEditor.contentEditable = 'true';
    } else {
      activeSecTitleInput.value = '請在左側選擇一個小節...';
      richEditor.innerHTML = '<p style="color:#94a3b8; text-align:center; padding: 40px 0;">尚未選擇小節</p>';
      activeSecTitleInput.disabled = true;
      richEditor.contentEditable = 'false';
    }
  }

  function saveCurrentSectionContent() {
    const sec = getActiveSection();
    if (sec) {
      sec.title = activeSecTitleInput.value.trim() || sec.title;
      sec.contentHtml = richEditor.innerHTML;
      saveStatusText.textContent = `已儲存：${new Date().toLocaleTimeString()}`;
    }
  }

  btnSaveCurrent.addEventListener('click', () => {
    saveCurrentSectionContent();
    renderTree();
  });

  activeSecTitleInput.addEventListener('input', () => {
    const sec = getActiveSection();
    if (sec) {
      sec.title = activeSecTitleInput.value.trim();
    }
  });

  // --------------------------------------------------------------------------
  // 6. WYSIWYG 工具列指令
  // --------------------------------------------------------------------------
  function initWysiwygToolbar() {
    document.querySelectorAll('.tool-btn[data-cmd]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const cmd = btn.dataset.cmd;
        const val = btn.dataset.val || null;
        document.execCommand(cmd, false, val);
        richEditor.focus();
      });
    });

    // 插入資訊框 (Info)
    document.getElementById('btn-insert-info').addEventListener('click', () => {
      insertHtmlAtCursor(`
        <div class="callout-box info-box">
          <div class="callout-title">ℹ️ 提示說明</div>
          <div class="callout-content">請在此輸入提示內容...</div>
        </div><p><br></p>
      `);
    });

    // 插入警告框 (Warning)
    document.getElementById('btn-insert-warning').addEventListener('click', () => {
      insertHtmlAtCursor(`
        <div class="callout-box warning-box">
          <div class="callout-title">⚠️ 注意事項</div>
          <div class="callout-content">請在此輸入注意事項...</div>
        </div><p><br></p>
      `);
    });

    // 插入技巧框 (Tip)
    document.getElementById('btn-insert-tip').addEventListener('click', () => {
      insertHtmlAtCursor(`
        <div class="callout-box tip-box">
          <div class="callout-title">💡 操作技巧</div>
          <div class="callout-content">請在此輸入技巧內容...</div>
        </div><p><br></p>
      `);
    });

    // 插入表格
    document.getElementById('btn-insert-table').addEventListener('click', () => {
      insertHtmlAtCursor(`
        <div class="table-responsive">
          <table>
            <thead>
              <tr><th>標題 1</th><th>標題 2</th><th>標題 3</th></tr>
            </thead>
            <tbody>
              <tr><td>資料 A1</td><td>資料 B1</td><td>資料 C1</td></tr>
              <tr><td>資料 A2</td><td>資料 B2</td><td>資料 C2</td></tr>
            </tbody>
          </table>
        </div><p><br></p>
      `);
    });

    // 點擊上傳圖片按鈕
    btnUploadImage.addEventListener('click', () => {
      imageUploadInput.click();
    });

    imageUploadInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        compressAndInsertImage(file);
      }
      imageUploadInput.value = '';
    });
  }

  function insertHtmlAtCursor(html) {
    richEditor.focus();
    document.execCommand('insertHTML', false, html);
  }

  // --------------------------------------------------------------------------
  // 7. 圖片剪貼簿貼上與 Canvas Base64 自動壓縮
  // --------------------------------------------------------------------------
  function initImagePasteHandler() {
    richEditor.addEventListener('paste', (e) => {
      const items = (e.clipboardData || e.originalEvent?.clipboardData)?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.indexOf('image') !== -1) {
          e.preventDefault();
          const blob = item.getAsFile();
          compressAndInsertImage(blob);
          return;
        }
      }
    });
  }

  function compressAndInsertImage(file) {
    saveStatusText.textContent = '正在優化與壓縮圖片為 Base64...';
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxWidth = 1280;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        // 壓縮成高品質 JPEG 85%
        const base64Url = canvas.toDataURL('image/jpeg', 0.85);
        insertHtmlAtCursor(`<img src="${base64Url}" alt="操作截圖"><p><br></p>`);
        saveStatusText.textContent = '圖片已成功內嵌為 Base64！';
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // --------------------------------------------------------------------------
  // 8. 備份 JSON 與匯入功能
  // --------------------------------------------------------------------------
  btnBackupJson.addEventListener('click', () => {
    saveCurrentSectionContent();
    const jsonStr = JSON.stringify(manualData, null, 2);
    downloadFile(jsonStr, '凱比教育手冊_完整編輯備份.json', 'application/json');
  });

  btnImportFile.addEventListener('click', () => {
    fileImportInput.click();
  });

  fileImportInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target.result;
      try {
        if (file.name.endsWith('.json')) {
          const parsed = JSON.parse(content);
          if (Array.isArray(parsed)) {
            manualData = parsed;
            manualData.forEach(ch => {
              if (ch.checked === undefined) ch.checked = true;
              (ch.sections || []).forEach(s => {
                if (s.checked === undefined) s.checked = true;
              });
            });
            activeChapterId = manualData[0]?.id || null;
            activeSectionId = manualData[0]?.sections?.[0]?.id || null;
            renderTree();
            loadActiveSectionContent();
            alert('JSON 備份檔案已成功載入！');
          }
        } else if (file.name.endsWith('.html')) {
          // 從匯出的 HTML 中擷取 DEFAULT_MANUAL_DATA
          const match = content.match(/window\.DEFAULT_MANUAL_DATA\s*=\s*(\[[\s\S]*?\]);/);
          if (match) {
            const parsed = JSON.parse(match[1]);
            manualData = parsed;
            manualData.forEach(ch => {
              if (ch.checked === undefined) ch.checked = true;
              (ch.sections || []).forEach(s => {
                if (s.checked === undefined) s.checked = true;
              });
            });
            activeChapterId = manualData[0]?.id || null;
            activeSectionId = manualData[0]?.sections?.[0]?.id || null;
            renderTree();
            loadActiveSectionContent();
            alert('已從 HTML 檔案中成功還原授權手冊章節資料！');
          } else {
            alert('未能在該 HTML 檔案中找到有效的手冊資料變數。');
          }
        }
      } catch (err) {
        alert('檔案解析失敗，請確認檔案格式是否正確。');
        console.error(err);
      }
    };
    reader.readAsText(file);
    fileImportInput.value = '';
  });

  // --------------------------------------------------------------------------
  // 9. 預覽授權版本
  // --------------------------------------------------------------------------
  btnPreviewModal.addEventListener('click', async () => {
    saveCurrentSectionContent();
    const safeData = buildSafeData();

    if (safeData.length === 0) {
      alert('請至少勾選一個章節或小節以進行預覽！');
      return;
    }

    const templateHtml = await getTemplateHtml();
    if (!templateHtml) {
      alert('無法取得手冊範本內容 (index.html)。');
      return;
    }

    const inlineScript = '<script>\n' +
      '// 凱比教育手冊 · 授權專用獨立資料庫 (已安全剔除未授權章節)\n' +
      'window.DEFAULT_MANUAL_DATA = ' + JSON.stringify(safeData) + ';\n' +
      '</' + 'script>';

    const previewHtml = templateHtml.replace(/<script\s+src=["']docs-data\.js["']><\/script>/i, inlineScript);
    const blob = new Blob([previewHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
  });

  // --------------------------------------------------------------------------
  // 10. 深度安全隔離過濾與單檔離線 HTML 匯出 (核心關鍵)
  // --------------------------------------------------------------------------
  btnExportHtml.addEventListener('click', () => {
    saveCurrentSectionContent();

    let allowedChaptersCount = 0;
    let allowedSectionsCount = 0;
    let excludedSectionsCount = 0;

    manualData.forEach(ch => {
      const allowedSecs = (ch.sections || []).filter(s => s.checked);
      if (allowedSecs.length > 0) {
        allowedChaptersCount++;
        allowedSectionsCount += allowedSecs.length;
      }
      excludedSectionsCount += ((ch.sections || []).length - allowedSecs.length);
    });

    exportSummaryText.innerHTML = `
      <b>已核准授權章節</b>：${allowedChaptersCount} 個大章，共 ${allowedSectionsCount} 個小節<br>
      <span style="color:#ef4444;"><b>安全過濾排除</b>：已徹底移除 ${excludedSectionsCount} 個未勾選小節（絕無外洩可能）</span>
    `;

    exportModal.classList.add('active');
  });

  btnCloseExportModal.addEventListener('click', () => exportModal.classList.remove('active'));
  btnCancelExport.addEventListener('click', () => exportModal.classList.remove('active'));

  btnConfirmExport.addEventListener('click', async () => {
    saveCurrentSectionContent();
    const filename = exportFilenameInput.value.trim() || '凱比教育手冊_合作廠商版.html';

    const safeData = buildSafeData();

    if (safeData.length === 0) {
      alert('請至少勾選一個章節或小節才能進行匯出！');
      return;
    }

    try {
      const templateHtml = await getTemplateHtml();
      if (!templateHtml) {
        throw new Error('未取得首頁範本內容 (index.html)');
      }

      // 將資料庫深層過濾後的 safeData 直接以行內 Script 替換原本的外部引用
      const inlineDataScript = '<script>\n' +
        '// ==========================================================================\n' +
        '// 凱比教育手冊 · 廠商專用獨立資料庫 (深度安全隔離：未授權小節已徹底永久剔除)\n' +
        '// ==========================================================================\n' +
        'window.DEFAULT_MANUAL_DATA = ' + JSON.stringify(safeData) + ';\n' +
        '</' + 'script>';

      const finalHtml = templateHtml.replace(/<script\s+src=["']docs-data\.js["']><\/script>/i, inlineDataScript);

      // 下載單一獨立 HTML 檔案
      downloadFile(finalHtml, filename, 'text/html');
      exportModal.classList.remove('active');

      alert(`「${filename}」已成功匯出！\n\n【安全核驗合格】\n未勾選之章節小節已自原始碼與 DOM 中 100% 徹底剃除。\n此單一 HTML 檔完整內嵌純向量 SVG 凱比機器人眼球追隨動態、樣式與閱讀器，完全離線雙擊即可直接瀏覽！`);
    } catch (err) {
      console.error(err);
      alert('匯出失敗：' + err.message);
    }
  });

  // --------------------------------------------------------------------------
  // 11. 輔助工具函式
  // --------------------------------------------------------------------------
  /**
   * 深度安全過濾：產生只包含已勾選小節之純淨資料物件
   */
  function buildSafeData() {
    const safeData = [];
    manualData.forEach(chapter => {
      const checkedSecs = (chapter.sections || []).filter(s => s.checked === true);
      if (checkedSecs.length > 0) {
        safeData.push({
          id: chapter.id,
          title: chapter.title,
          badge: chapter.badge || 'Chapter',
          icon: chapter.icon || '📖',
          desc: chapter.desc || '',
          sections: checkedSecs.map(s => ({
            id: s.id,
            title: s.title,
            contentHtml: s.contentHtml
          }))
        });
      }
    });
    return safeData;
  }

  /**
   * 取得 index.html 範本內容（優先由預編譯的 window.INDEX_TEMPLATE 讀取，支援 100% 離線 file:///）
   */
  async function getTemplateHtml() {
    if (window.INDEX_TEMPLATE && typeof window.INDEX_TEMPLATE === 'string' && window.INDEX_TEMPLATE.length > 100) {
      return window.INDEX_TEMPLATE;
    }
    try {
      const resp = await fetch('index.html');
      if (resp.ok) {
        return await resp.text();
      }
    } catch (e) {
      console.warn('Fetch fallback failed:', e);
    }
    return '';
  }

  /**
   * 觸發瀏覽器下載檔案
   */
  function downloadFile(content, fileName, contentType) {
    const blob = new Blob([content], { type: contentType });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
    }, 150);
  }
});
