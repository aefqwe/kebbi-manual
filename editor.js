/**
 * 凱比機器人教育訓練手冊 · 視覺化管理後台與權限匯出器邏輯 (三層結構版)
 *
 * 核心功能：
 * 1. 三層階層目錄樹（章 Chapter -> 節 Section -> 小節 Sub-section）增刪改、上下排序與自動重編 X.Y / X.Y.Z 編號
 * 2. 三態勾選框（Checkbox）跨三層聯動控制
 * 3. 所見即所得（WYSIWYG）富文本編輯、Canvas Base64 壓縮貼圖
 * 4. 完整儲存機制（State + LocalStorage + Toast 回饋）與 isDirty 未儲存離開防呆
 * 5. 深度安全隔離過濾（Deep Filter）＋ 徹底移除後台入口，一鍵匯出純淨唯讀單檔 HTML
 */

document.addEventListener('DOMContentLoaded', () => {
  const STORAGE_KEY = 'kebbi_manual_data_v1';
  const LEGACY_STORAGE_KEY = 'kebbi_manual_editor_v3';

  // --------------------------------------------------------------------------
  // 1. 資料模型初始化 (優先讀取共用 LocalStorage，無則深拷貝 docs-data.js)
  // --------------------------------------------------------------------------
  function normalizeData(raw) {
    return (Array.isArray(raw) ? raw : []).map(ch => ({
      ...ch,
      checked: ch.checked !== undefined ? !!ch.checked : true,
      sections: (ch.sections || []).map(sec => ({
        ...sec,
        checked: sec.checked !== undefined ? !!sec.checked : true,
        subsections: (sec.subsections || []).map(sub => ({
          ...sub,
          checked: sub.checked !== undefined ? !!sub.checked : true
        }))
      }))
    }));
  }

  function loadInitialData() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (!localStorage.getItem(STORAGE_KEY)) {
            localStorage.setItem(STORAGE_KEY, saved);
          }
          return normalizeData(parsed);
        }
      }
    } catch (e) {
      console.warn('LocalStorage 讀取失敗，改用預設資料：', e);
    }
    return normalizeData(window.DEFAULT_MANUAL_DATA || []);
  }

  let manualData = loadInitialData();

  // 展開/收合狀態（以物件參照追蹤，排序或重編編號時不遺失狀態）
  let collapsedChapters = new WeakSet();
  let collapsedSections = new WeakSet();

  // 使用物件參照追蹤當前編輯目標，調整排序時不會遺失焦點
  let activeTarget = null; // { type: 'section' | 'subsection', chapter, section, sub? }
  let isDirty = false;

  // 預設選取第一章第一節（或第一個小節）
  function selectFirstAvailable() {
    const ch = manualData[0];
    if (!ch || !ch.sections || ch.sections.length === 0) {
      activeTarget = null;
      return;
    }
    const sec = ch.sections[0];
    activeTarget = { type: 'section', chapter: ch, section: sec, sub: null };
  }
  selectFirstAvailable();

  // --------------------------------------------------------------------------
  // 2. DOM 元素快取
  // --------------------------------------------------------------------------
  const treeContainer = document.getElementById('tree-container');
  const selectionCounter = document.getElementById('selection-counter');
  const btnToggleExpandAll = document.getElementById('btn-toggle-expand-all');
  const btnToggleAllCheck = document.getElementById('btn-toggle-all-check');
  const btnRenumberAll = document.getElementById('btn-renumber-all');
  const btnAddChapter = document.getElementById('btn-add-chapter');

  const editorBreadcrumb = document.getElementById('editor-breadcrumb');
  const activeSecTitleInput = document.getElementById('active-sec-title');
  const richEditor = document.getElementById('rich-editor');
  const dirtyBadge = document.getElementById('dirty-badge');
  const btnSaveCurrent = document.getElementById('btn-save-current');
  const saveStatusText = document.getElementById('save-status-text');

  const btnBackReader = document.getElementById('btn-back-reader');
  const fileImportInput = document.getElementById('file-import-input');
  const btnImportFile = document.getElementById('btn-import-file');
  const btnBackupJson = document.getElementById('btn-backup-json');
  const btnResetDefault = document.getElementById('btn-reset-default');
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
  const toastContainer = document.getElementById('toast-container');

  // --------------------------------------------------------------------------
  // 3. Toast 與未儲存狀態 (isDirty) 防呆
  // --------------------------------------------------------------------------
  function showToast(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  function setDirty(dirty) {
    isDirty = !!dirty;
    dirtyBadge.classList.toggle('visible', isDirty);
    if (isDirty) {
      saveStatusText.textContent = '尚有未儲存的變更';
    }
  }

  function confirmLeaveIfDirty(actionDesc = '切換頁面') {
    if (!isDirty) return true;
    return confirm(`尚有未儲存的變更，確定要${actionDesc}嗎？\n\n按「確定」放棄未儲存的修改；按「取消」留在目前頁面並請先點擊「儲存段落」。`);
  }

  // 視窗關閉 / 重新整理防呆
  window.addEventListener('beforeunload', (e) => {
    if (isDirty) {
      e.preventDefault();
      e.returnValue = '尚有未儲存的變更，確定要離開嗎？';
    }
  });

  // 返回前台防呆
  btnBackReader.addEventListener('click', (e) => {
    if (!confirmLeaveIfDirty('返回前台閱讀頁')) {
      e.preventDefault();
    }
  });

  // Ctrl+S 快速儲存
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveCurrentSectionContent(true);
    }
  });

  // --------------------------------------------------------------------------
  // 4. 自動編號重算 (嚴格維持 X.Y 與 X.Y.Z 格式)
  // --------------------------------------------------------------------------
  const ZH_NUMS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  function toChineseNum(n) {
    if (n <= 10) return ZH_NUMS[n];
    if (n < 20) return '十' + ZH_NUMS[n - 10];
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    return ZH_NUMS[tens] + '十' + (ones ? ZH_NUMS[ones] : '');
  }

  function stripNumberPrefix(title) {
    return (title || '')
      .replace(/^\d+(?:[.\-]\d+)*\.?\s*/, '')
      .trim();
  }

  function renumberHierarchy() {
    manualData.forEach((ch, cIdx) => {
      const cNum = cIdx + 1;
      ch.id = `ch${cNum}`;
      ch.badge = `Chapter ${String(cNum).padStart(2, '0')}`;

      if (/^第[一二三四五六七八九十百\d]+章/.test(ch.title)) {
        ch.title = ch.title.replace(/^第[一二三四五六七八九十百\d]+章/, `第${toChineseNum(cNum)}章`);
      }

      (ch.sections || []).forEach((sec, sIdx) => {
        const sNum = sIdx + 1;
        sec.id = `${cNum}-${sNum}`;
        const cleanSec = stripNumberPrefix(sec.title) || '未命名節';
        sec.title = `${cNum}.${sNum} ${cleanSec}`;

        (sec.subsections || []).forEach((sub, uIdx) => {
          const uNum = uIdx + 1;
          sub.id = `${cNum}-${sNum}-${uNum}`;
          const cleanSub = stripNumberPrefix(sub.title) || '未命名小節';
          sub.title = `${cNum}.${sNum}.${uNum} ${cleanSub}`;
        });
      });
    });

    // 若右側正顯示受影響的項目，同步更新標題與麵包屑
    if (activeTarget) {
      const item = activeTarget.type === 'subsection' ? activeTarget.sub : activeTarget.section;
      if (item) {
        activeSecTitleInput.value = item.title;
        renderEditorBreadcrumb();
      }
    }
  }

  // --------------------------------------------------------------------------
  // 5. 初始化介面
  // --------------------------------------------------------------------------
  renderTree();
  loadActiveContent();
  initWysiwygToolbar();
  initImagePasteHandler();

  // --------------------------------------------------------------------------
  // 6. 左側三層階層目錄樹渲染
  // --------------------------------------------------------------------------
  function getSectionCheckStats(sec) {
    const subs = sec.subsections || [];
    if (subs.length === 0) {
      return { total: 1, checked: sec.checked ? 1 : 0, state: sec.checked ? 'all' : 'none' };
    }
    const checkedSubs = subs.filter(u => u.checked).length;
    if (checkedSubs === 0) return { total: subs.length, checked: 0, state: 'none' };
    if (checkedSubs === subs.length) return { total: subs.length, checked: subs.length, state: 'all' };
    return { total: subs.length, checked: checkedSubs, state: 'partial' };
  }

  function updateToggleExpandAllLabel() {
    if (!btnToggleExpandAll) return;
    let hasCollapsed = false;
    manualData.forEach(ch => {
      if (collapsedChapters.has(ch)) hasCollapsed = true;
      (ch.sections || []).forEach(sec => {
        if ((sec.subsections || []).length > 0 && collapsedSections.has(sec)) {
          hasCollapsed = true;
        }
      });
    });
    btnToggleExpandAll.textContent = hasCollapsed ? '⊞ 全部展開' : '⊟ 全部收合';
    btnToggleExpandAll.dataset.mode = hasCollapsed ? 'expand' : 'collapse';
  }

  function renderTree() {
    const prevScrollTop = treeContainer.scrollTop;
    treeContainer.innerHTML = '';
    let totalLeafItems = 0;
    let checkedLeafItems = 0;

    manualData.forEach((chapter, chIdx) => {
      const chCard = document.createElement('div');
      chCard.className = 'tree-chapter-card';
      if (collapsedChapters.has(chapter)) {
        chCard.classList.add('collapsed');
      }

      // 計算章節勾選三態
      let chTotal = 0;
      let chChecked = 0;
      (chapter.sections || []).forEach(sec => {
        const st = getSectionCheckStats(sec);
        chTotal += st.total;
        chChecked += st.checked;
      });
      totalLeafItems += chTotal;
      checkedLeafItems += chChecked;

      // ---- 章節列 ----
      const chRow = document.createElement('div');
      chRow.className = 'chapter-row';

      // 第一層展開/收合箭頭按鈕（完整阻止事件冒泡，避免被拖曳或父層事件攔截）
      const chToggleBtn = document.createElement('button');
      chToggleBtn.type = 'button';
      chToggleBtn.className = 'tree-toggle-btn';
      chToggleBtn.draggable = false;
      chToggleBtn.title = collapsedChapters.has(chapter) ? '展開章節' : '收合章節';
      chToggleBtn.setAttribute('aria-label', '展開或收合章節');
      chToggleBtn.innerHTML = '<span class="toggle-chev">▾</span>';
      chToggleBtn.addEventListener('mousedown', (e) => e.stopPropagation());
      chToggleBtn.addEventListener('dragstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      chToggleBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (collapsedChapters.has(chapter)) {
          collapsedChapters.delete(chapter);
          chCard.classList.remove('collapsed');
          chToggleBtn.title = '收合章節';
        } else {
          collapsedChapters.add(chapter);
          chCard.classList.add('collapsed');
          chToggleBtn.title = '展開章節';
        }
        updateToggleExpandAllLabel();
      });

      const chCheckbox = document.createElement('input');
      chCheckbox.type = 'checkbox';
      chCheckbox.className = 'chapter-checkbox';
      if (chTotal === 0 || chChecked === 0) {
        chCheckbox.checked = false;
        chCheckbox.indeterminate = false;
        chapter.checked = false;
      } else if (chChecked === chTotal) {
        chCheckbox.checked = true;
        chCheckbox.indeterminate = false;
        chapter.checked = true;
      } else {
        chCheckbox.checked = false;
        chCheckbox.indeterminate = true;
        chapter.checked = false;
      }

      chCheckbox.addEventListener('click', (e) => e.stopPropagation());
      chCheckbox.addEventListener('change', (e) => {
        e.stopPropagation();
        const next = chCheckbox.checked;
        chapter.checked = next;
        (chapter.sections || []).forEach(sec => {
          sec.checked = next;
          (sec.subsections || []).forEach(sub => (sub.checked = next));
        });
        setDirty(true);
        renderTree();
      });

      const chNameInput = document.createElement('input');
      chNameInput.type = 'text';
      chNameInput.className = 'chapter-name-input';
      chNameInput.value = chapter.title;
      chNameInput.title = '點擊可直接修改章節標題';
      chNameInput.addEventListener('click', (e) => e.stopPropagation());
      chNameInput.addEventListener('change', (e) => {
        chapter.title = e.target.value.trim() || '未命名章節';
        setDirty(true);
        renderEditorBreadcrumb();
      });

      const chActions = document.createElement('div');
      chActions.className = 'item-actions';
      chActions.innerHTML = `
        <button type="button" class="btn-icon btn-add-sec" title="在此章節新增第二層節 (X.Y)">➕節</button>
        <button type="button" class="btn-icon btn-up-ch" title="上移章節" ${chIdx === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="btn-icon btn-dn-ch" title="下移章節" ${chIdx === manualData.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="btn-icon btn-del-ch" title="刪除章節" style="color:#ef4444;">🗑️</button>
      `;

      chActions.querySelector('.btn-add-sec').addEventListener('click', (e) => {
        e.stopPropagation();
        if (!confirmLeaveIfDirty('新增節')) return;
        const cNum = chIdx + 1;
        const sNum = chapter.sections.length + 1;
        const newSec = {
          id: `${cNum}-${sNum}`,
          title: `${cNum}.${sNum} 新增節`,
          contentHtml: '<p>請在此撰寫本節導言或內容...</p>',
          checked: true,
          subsections: []
        };
        chapter.sections.push(newSec);
        collapsedChapters.delete(chapter);
        activeTarget = { type: 'section', chapter, section: newSec, sub: null };
        setDirty(true);
        renderTree();
        loadActiveContent();
        showToast(`已新增「${newSec.title}」`);
      });

      chActions.querySelector('.btn-up-ch').addEventListener('click', (e) => {
        e.stopPropagation();
        if (chIdx > 0) {
          [manualData[chIdx - 1], manualData[chIdx]] = [manualData[chIdx], manualData[chIdx - 1]];
          renumberHierarchy();
          setDirty(true);
          renderTree();
          showToast('已上移章節並自動更新編號');
        }
      });

      chActions.querySelector('.btn-dn-ch').addEventListener('click', (e) => {
        e.stopPropagation();
        if (chIdx < manualData.length - 1) {
          [manualData[chIdx + 1], manualData[chIdx]] = [manualData[chIdx], manualData[chIdx + 1]];
          renumberHierarchy();
          setDirty(true);
          renderTree();
          showToast('已下移章節並自動更新編號');
        }
      });

      chActions.querySelector('.btn-del-ch').addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm(`確定要刪除「${chapter.title}」及其底下所有節與小節嗎？`)) {
          manualData.splice(chIdx, 1);
          if (activeTarget && activeTarget.chapter === chapter) {
            selectFirstAvailable();
          }
          renumberHierarchy();
          setDirty(true);
          renderTree();
          loadActiveContent();
          showToast('已刪除章節並重新編號', 'warn');
        }
      });

      chRow.appendChild(chToggleBtn);
      chRow.appendChild(chCheckbox);
      chRow.appendChild(chNameInput);
      chRow.appendChild(chActions);
      chCard.appendChild(chRow);

      // ---- 第二層：節列表 ----
      const secUl = document.createElement('ul');
      secUl.className = 'section-list';

      (chapter.sections || []).forEach((sec, sIdx) => {
        const subs = sec.subsections || [];
        const secWrap = document.createElement('li');
        secWrap.className = 'section-item-wrap';
        if (subs.length > 0 && collapsedSections.has(sec)) {
          secWrap.classList.add('collapsed');
        }

        const secRow = document.createElement('div');
        secRow.className = 'section-row';
        if (activeTarget && activeTarget.type === 'section' && activeTarget.section === sec) {
          secRow.classList.add('active');
        }

        // 第二層展開/收合箭頭（有第三層小節時顯示可點擊箭頭，否則顯示對齊圓點）
        if (subs.length > 0) {
          const secToggleBtn = document.createElement('button');
          secToggleBtn.type = 'button';
          secToggleBtn.className = 'tree-toggle-btn';
          secToggleBtn.draggable = false;
          secToggleBtn.title = collapsedSections.has(sec) ? '展開小節' : '收合小節';
          secToggleBtn.setAttribute('aria-label', '展開或收合小節');
          secToggleBtn.innerHTML = '<span class="toggle-chev">▾</span>';
          secToggleBtn.addEventListener('mousedown', (e) => e.stopPropagation());
          secToggleBtn.addEventListener('dragstart', (e) => {
            e.preventDefault();
            e.stopPropagation();
          });
          secToggleBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (collapsedSections.has(sec)) {
              collapsedSections.delete(sec);
              secWrap.classList.remove('collapsed');
              secToggleBtn.title = '收合小節';
            } else {
              collapsedSections.add(sec);
              secWrap.classList.add('collapsed');
              secToggleBtn.title = '展開小節';
            }
            updateToggleExpandAllLabel();
          });
          secRow.appendChild(secToggleBtn);
        } else {
          const spacer = document.createElement('span');
          spacer.className = 'tree-toggle-spacer';
          spacer.textContent = '•';
          secRow.appendChild(spacer);
        }

        const secStat = getSectionCheckStats(sec);
        const secCheckbox = document.createElement('input');
        secCheckbox.type = 'checkbox';
        secCheckbox.className = 'section-checkbox';
        if (secStat.state === 'all') {
          secCheckbox.checked = true;
          secCheckbox.indeterminate = false;
          sec.checked = true;
        } else if (secStat.state === 'none') {
          secCheckbox.checked = false;
          secCheckbox.indeterminate = false;
          sec.checked = false;
        } else {
          secCheckbox.checked = false;
          secCheckbox.indeterminate = true;
          sec.checked = false;
        }

        secCheckbox.addEventListener('click', (e) => e.stopPropagation());
        secCheckbox.addEventListener('change', (e) => {
          e.stopPropagation();
          const next = secCheckbox.checked;
          sec.checked = next;
          (sec.subsections || []).forEach(sub => (sub.checked = next));
          setDirty(true);
          renderTree();
        });

        const secNameInput = document.createElement('input');
        secNameInput.type = 'text';
        secNameInput.className = 'section-name-input';
        secNameInput.value = sec.title;
        secNameInput.title = '點擊可手動微調編號或標題';
        secNameInput.addEventListener('click', (e) => e.stopPropagation());
        secNameInput.addEventListener('change', (e) => {
          sec.title = e.target.value.trim() || '未命名節';
          if (activeTarget && activeTarget.type === 'section' && activeTarget.section === sec) {
            activeSecTitleInput.value = sec.title;
          }
          setDirty(true);
          renderEditorBreadcrumb();
        });

        const secActions = document.createElement('div');
        secActions.className = 'item-actions';
        secActions.innerHTML = `
          <button type="button" class="btn-icon btn-add-sub" title="在此節底下新增第三層小節 (X.Y.Z)">➕小節</button>
          <button type="button" class="btn-icon btn-up-sec" title="上移此節" ${sIdx === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="btn-icon btn-dn-sec" title="下移此節" ${sIdx === chapter.sections.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="btn-icon btn-del-sec" title="刪除此節" style="color:#ef4444;">✕</button>
        `;

        secActions.querySelector('.btn-add-sub').addEventListener('click', (e) => {
          e.stopPropagation();
          if (!confirmLeaveIfDirty('新增第三層小節')) return;
          if (!sec.subsections) sec.subsections = [];
          const cNum = chIdx + 1;
          const sNum = sIdx + 1;
          const uNum = sec.subsections.length + 1;
          const newSub = {
            id: `${cNum}-${sNum}-${uNum}`,
            title: `${cNum}.${sNum}.${uNum} 新增小節`,
            contentHtml: '<p>請在此撰寫小節內容...</p>',
            checked: true
          };
          sec.subsections.push(newSub);
          collapsedChapters.delete(chapter);
          collapsedSections.delete(sec);
          activeTarget = { type: 'subsection', chapter, section: sec, sub: newSub };
          setDirty(true);
          renderTree();
          loadActiveContent();
          showToast(`已新增第三層小節「${newSub.title}」`);
        });

        secActions.querySelector('.btn-up-sec').addEventListener('click', (e) => {
          e.stopPropagation();
          if (sIdx > 0) {
            [chapter.sections[sIdx - 1], chapter.sections[sIdx]] = [chapter.sections[sIdx], chapter.sections[sIdx - 1]];
            renumberHierarchy();
            setDirty(true);
            renderTree();
            showToast('已上移節並自動重編編號');
          }
        });

        secActions.querySelector('.btn-dn-sec').addEventListener('click', (e) => {
          e.stopPropagation();
          if (sIdx < chapter.sections.length - 1) {
            [chapter.sections[sIdx + 1], chapter.sections[sIdx]] = [chapter.sections[sIdx], chapter.sections[sIdx + 1]];
            renumberHierarchy();
            setDirty(true);
            renderTree();
            showToast('已下移節並自動重編編號');
          }
        });

        secActions.querySelector('.btn-del-sec').addEventListener('click', (e) => {
          e.stopPropagation();
          if (confirm(`確定要刪除「${sec.title}」及其所有小節嗎？`)) {
            chapter.sections.splice(sIdx, 1);
            if (activeTarget && activeTarget.section === sec) {
              selectFirstAvailable();
            }
            renumberHierarchy();
            setDirty(true);
            renderTree();
            loadActiveContent();
            showToast('已刪除節並重新編號', 'warn');
          }
        });

        secRow.addEventListener('click', (e) => {
          if (e.target === secCheckbox || e.target.closest('.item-actions') || e.target.closest('.tree-toggle-btn')) return;
          if (activeTarget && activeTarget.type === 'section' && activeTarget.section === sec) return;
          if (!confirmLeaveIfDirty('切換至其他段落')) return;
          activeTarget = { type: 'section', chapter, section: sec, sub: null };
          setDirty(false);
          renderTree();
          loadActiveContent();
        });

        secRow.appendChild(secCheckbox);
        secRow.appendChild(secNameInput);
        secRow.appendChild(secActions);
        secWrap.appendChild(secRow);

        // ---- 第三層：小節列表 (X.Y.Z) ----
        if (subs.length > 0) {
          const subUl = document.createElement('ul');
          subUl.className = 'sub-list';

          subs.forEach((sub, uIdx) => {
            const subLi = document.createElement('li');
            subLi.className = 'sub-row';
            if (activeTarget && activeTarget.type === 'subsection' && activeTarget.sub === sub) {
              subLi.classList.add('active');
            }

            const subCheckbox = document.createElement('input');
            subCheckbox.type = 'checkbox';
            subCheckbox.className = 'sub-checkbox';
            subCheckbox.checked = !!sub.checked;
            subCheckbox.addEventListener('click', (e) => e.stopPropagation());
            subCheckbox.addEventListener('change', (e) => {
              e.stopPropagation();
              sub.checked = subCheckbox.checked;
              setDirty(true);
              renderTree();
            });

            const subNameInput = document.createElement('input');
            subNameInput.type = 'text';
            subNameInput.className = 'sub-name-input';
            subNameInput.value = sub.title;
            subNameInput.title = '點擊可手動微調 X.Y.Z 編號或標題';
            subNameInput.addEventListener('click', (e) => e.stopPropagation());
            subNameInput.addEventListener('change', (e) => {
              sub.title = e.target.value.trim() || '未命名小節';
              if (activeTarget && activeTarget.type === 'subsection' && activeTarget.sub === sub) {
                activeSecTitleInput.value = sub.title;
              }
              setDirty(true);
              renderEditorBreadcrumb();
            });

            const subActions = document.createElement('div');
            subActions.className = 'item-actions';
            subActions.innerHTML = `
              <button type="button" class="btn-icon btn-up-sub" title="上移小節" ${uIdx === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="btn-icon btn-dn-sub" title="下移小節" ${uIdx === subs.length - 1 ? 'disabled' : ''}>↓</button>
              <button type="button" class="btn-icon btn-del-sub" title="刪除小節" style="color:#ef4444;">✕</button>
            `;

            subActions.querySelector('.btn-up-sub').addEventListener('click', (e) => {
              e.stopPropagation();
              if (uIdx > 0) {
                [subs[uIdx - 1], subs[uIdx]] = [subs[uIdx], subs[uIdx - 1]];
                renumberHierarchy();
                setDirty(true);
                renderTree();
                showToast('已上移小節並自動更新 X.Y.Z 編號');
              }
            });

            subActions.querySelector('.btn-dn-sub').addEventListener('click', (e) => {
              e.stopPropagation();
              if (uIdx < subs.length - 1) {
                [subs[uIdx + 1], subs[uIdx]] = [subs[uIdx], subs[uIdx + 1]];
                renumberHierarchy();
                setDirty(true);
                renderTree();
                showToast('已下移小節並自動更新 X.Y.Z 編號');
              }
            });

            subActions.querySelector('.btn-del-sub').addEventListener('click', (e) => {
              e.stopPropagation();
              if (confirm(`確定要刪除「${sub.title}」嗎？`)) {
                subs.splice(uIdx, 1);
                if (activeTarget && activeTarget.sub === sub) {
                  activeTarget = { type: 'section', chapter, section: sec, sub: null };
                }
                renumberHierarchy();
                setDirty(true);
                renderTree();
                loadActiveContent();
                showToast('已刪除小節並重新編號', 'warn');
              }
            });

            subLi.addEventListener('click', (e) => {
              if (e.target === subCheckbox || e.target.closest('.item-actions')) return;
              if (activeTarget && activeTarget.type === 'subsection' && activeTarget.sub === sub) return;
              if (!confirmLeaveIfDirty('切換至其他小節')) return;
              activeTarget = { type: 'subsection', chapter, section: sec, sub };
              setDirty(false);
              renderTree();
              loadActiveContent();
            });

            subLi.appendChild(subCheckbox);
            subLi.appendChild(subNameInput);
            subLi.appendChild(subActions);
            subUl.appendChild(subLi);
          });

          secWrap.appendChild(subUl);
        }

        secUl.appendChild(secWrap);
      });

      chCard.appendChild(secUl);
      treeContainer.appendChild(chCard);
    });

    selectionCounter.textContent = `(已選 ${checkedLeafItems}/${totalLeafItems} 項)`;
    updateToggleExpandAllLabel();
    treeContainer.scrollTop = prevScrollTop;
  }

  // 全部展開 / 全部收合
  if (btnToggleExpandAll) {
    btnToggleExpandAll.addEventListener('click', () => {
      const shouldExpand = btnToggleExpandAll.dataset.mode === 'expand';
      manualData.forEach(ch => {
        if (shouldExpand) {
          collapsedChapters.delete(ch);
        } else {
          collapsedChapters.add(ch);
        }
        (ch.sections || []).forEach(sec => {
          if ((sec.subsections || []).length > 0) {
            if (shouldExpand) {
              collapsedSections.delete(sec);
            } else {
              collapsedSections.add(sec);
            }
          }
        });
      });
      renderTree();
    });
  }

  // 全選 / 取消全選
  btnToggleAllCheck.addEventListener('click', () => {
    let allChecked = true;
    manualData.forEach(c => (c.sections || []).forEach(s => {
      if ((s.subsections || []).length > 0) {
        if (s.subsections.some(u => !u.checked)) allChecked = false;
      } else if (!s.checked) {
        allChecked = false;
      }
    }));
    const target = !allChecked;
    manualData.forEach(c => {
      c.checked = target;
      (c.sections || []).forEach(s => {
        s.checked = target;
        (s.subsections || []).forEach(u => (u.checked = target));
      });
    });
    setDirty(true);
    renderTree();
  });

  // 手動一鍵重整編號
  btnRenumberAll.addEventListener('click', () => {
    renumberHierarchy();
    setDirty(true);
    renderTree();
    showToast('已依目前排序重新計算所有 X.Y / X.Y.Z 編號');
  });

  // 新增大章節
  btnAddChapter.addEventListener('click', () => {
    if (!confirmLeaveIfDirty('新增章節')) return;
    const nextNum = manualData.length + 1;
    const newSec = {
      id: `${nextNum}-1`,
      title: `${nextNum}.1 第一節`,
      contentHtml: '<p>請在此撰寫本節內容...</p>',
      checked: true,
      subsections: [
        {
          id: `${nextNum}-1-1`,
          title: `${nextNum}.1.1 第一小節`,
          contentHtml: '<p>請在此撰寫小節內容...</p>',
          checked: true
        }
      ]
    };
    const newCh = {
      id: `ch${nextNum}`,
      title: `第${toChineseNum(nextNum)}章 新章節`,
      badge: `Chapter ${String(nextNum).padStart(2, '0')}`,
      icon: '📄',
      desc: '請在此輸入章節簡介...',
      checked: true,
      sections: [newSec]
    };
    manualData.push(newCh);
    activeTarget = { type: 'subsection', chapter: newCh, section: newSec, sub: newSec.subsections[0] };
    setDirty(true);
    renderTree();
    loadActiveContent();
    showToast(`已新增「${newCh.title}」`);
  });

  // --------------------------------------------------------------------------
  // 7. 右側內容載入、編輯偵測與儲存 (State + LocalStorage)
  // --------------------------------------------------------------------------
  function renderEditorBreadcrumb() {
    if (!activeTarget) {
      editorBreadcrumb.textContent = '請在左側選擇要編輯的節或小節';
      return;
    }
    if (activeTarget.type === 'subsection') {
      editorBreadcrumb.innerHTML = `
        <span class="level-pill lv3">第三層小節</span>
        <span>${activeTarget.chapter.title} &gt; ${activeTarget.section.title}</span>
      `;
    } else {
      const hasSubs = (activeTarget.section.subsections || []).length > 0;
      editorBreadcrumb.innerHTML = `
        <span class="level-pill">第二層節${hasSubs ? '（導言區）' : ''}</span>
        <span>${activeTarget.chapter.title}</span>
      `;
    }
  }

  function loadActiveContent() {
    renderEditorBreadcrumb();
    if (!activeTarget) {
      activeSecTitleInput.value = '';
      richEditor.innerHTML = '<p style="color:#94a3b8; text-align:center; padding: 40px 0;">尚未選擇節或小節</p>';
      activeSecTitleInput.disabled = true;
      richEditor.contentEditable = 'false';
      return;
    }

    const item = activeTarget.type === 'subsection' ? activeTarget.sub : activeTarget.section;
    activeSecTitleInput.disabled = false;
    richEditor.contentEditable = 'true';
    activeSecTitleInput.value = item.title || '';
    richEditor.innerHTML = item.contentHtml || '';
  }

  function saveCurrentSectionContent(showFeedback = true) {
    if (activeTarget) {
      const item = activeTarget.type === 'subsection' ? activeTarget.sub : activeTarget.section;
      if (item) {
        item.title = activeSecTitleInput.value.trim() || item.title;
        item.contentHtml = richEditor.innerHTML;
      }
    }

    // 寫入 LocalStorage 持久化保存
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(manualData));
    } catch (err) {
      console.error('LocalStorage 寫入失敗（可能是圖片容量過大）：', err);
      if (showFeedback) {
        showToast('已儲存至目前作業階段（本機暫存空間已滿，建議點擊「備份 JSON」）', 'warn');
      }
      setDirty(false);
      renderTree();
      return;
    }

    setDirty(false);
    const timeStr = new Date().toLocaleTimeString();
    saveStatusText.textContent = `✓ 已儲存：${timeStr}`;
    renderTree();
    renderEditorBreadcrumb();
    if (showFeedback) {
      showToast(`✓ 已成功儲存段落變更（${timeStr}）`);
    }
  }

  btnSaveCurrent.addEventListener('click', () => {
    saveCurrentSectionContent(true);
  });

  // 監聽右側編輯區與標題輸入，即時標記未儲存狀態
  activeSecTitleInput.addEventListener('input', () => {
    setDirty(true);
  });

  richEditor.addEventListener('input', () => {
    setDirty(true);
  });

  // --------------------------------------------------------------------------
  // 8. WYSIWYG 工具列、多變體提示框 (Callout Picker) 與 Base64 圖片壓縮
  // --------------------------------------------------------------------------
  const CALLOUT_THEMES = [
    { key: 'sky',      label: '天空藍 · 資訊',       defaultTitle: '提示說明',     color: '#0284c7', bg: '#e0f2fe', defaultIcon: 'info' },
    { key: 'amber',    label: '琥珀黃 · 注意',       defaultTitle: '注意事項',     color: '#d97706', bg: '#fef3c7', defaultIcon: 'warning' },
    { key: 'mint',     label: '薄荷綠 · 技巧建議',   defaultTitle: '操作技巧',     color: '#059669', bg: '#d1fae5', defaultIcon: 'bulb' },
    { key: 'coral',    label: '珊瑚紅 · 警告禁止',   defaultTitle: '重要警告',     color: '#e11d48', bg: '#ffe4e6', defaultIcon: 'ban' },
    { key: 'lavender', label: '薰衣草紫 · 重點觀念', defaultTitle: '核心觀念',     color: '#7c3aed', bg: '#ede9fe', defaultIcon: 'pin' },
    { key: 'stone',    label: '暖灰 · 補充備註',     defaultTitle: '補充備註',     color: '#78716c', bg: '#e7e5e4', defaultIcon: 'book' },
    { key: 'peach',    label: '蜜桃粉 · 長輩互動',   defaultTitle: '長輩互動撇步', color: '#f06543', bg: '#ffedd5', defaultIcon: 'heart' }
  ];

  const CALLOUT_ICONS = [
    { key: 'info',      label: '資訊',     svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>' },
    { key: 'warning',   label: '警告',     svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>' },
    { key: 'bulb',      label: '燈泡技巧', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>' },
    { key: 'pin',       label: '重點圖釘', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>' },
    { key: 'check',     label: '打勾確認', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>' },
    { key: 'ban',       label: '禁止錯誤', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>' },
    { key: 'robot',     label: '凱比機器人', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="3"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>' },
    { key: 'heart',     label: '照護關懷', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>' },
    { key: 'wrench',    label: '維修排查', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>' },
    { key: 'megaphone', label: '廣播提醒', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>' },
    { key: 'sparkle',   label: '亮點提示', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>' },
    { key: 'book',      label: '補充說明', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>' }
  ];

  function getCalloutIconSvg(iconKey) {
    const found = CALLOUT_ICONS.find(i => i.key === iconKey) || CALLOUT_ICONS[0];
    return found.svg;
  }

  function getCalloutThemeObj(themeKey) {
    return CALLOUT_THEMES.find(t => t.key === themeKey) || CALLOUT_THEMES[0];
  }

  function detectCalloutTheme(box) {
    if (box.dataset.calloutTheme) return box.dataset.calloutTheme;
    if (box.classList.contains('warning-box')) return 'amber';
    if (box.classList.contains('tip-box')) return 'mint';
    return 'sky';
  }

  function detectCalloutIcon(box) {
    if (box.dataset.calloutIcon) return box.dataset.calloutIcon;
    const theme = detectCalloutTheme(box);
    return getCalloutThemeObj(theme).defaultIcon;
  }

  function applyCalloutStyle(box, themeKey, iconKey) {
    if (!box) return;
    box.classList.remove('info-box', 'warning-box', 'tip-box');
    box.dataset.calloutTheme = themeKey;
    box.dataset.calloutIcon = iconKey;

    let titleEl = box.querySelector('.callout-title');
    if (!titleEl) {
      titleEl = document.createElement('div');
      titleEl.className = 'callout-title';
      box.prepend(titleEl);
    }

    let iconEl = titleEl.querySelector('.callout-icon');
    if (!iconEl) {
      const existingText = titleEl.textContent.replace(/^[ℹ️⚠️💡📌✅❌🤖❤️🔧📢✨📖]\s*/, '').trim();
      titleEl.innerHTML = '';
      iconEl = document.createElement('span');
      iconEl.className = 'callout-icon';
      iconEl.setAttribute('contenteditable', 'false');
      iconEl.title = '點擊切換圖示或樣式';
      const textSpan = document.createElement('span');
      textSpan.className = 'callout-title-text';
      textSpan.textContent = existingText || getCalloutThemeObj(themeKey).defaultTitle;
      titleEl.appendChild(iconEl);
      titleEl.appendChild(textSpan);
    }
    iconEl.setAttribute('contenteditable', 'false');
    iconEl.innerHTML = getCalloutIconSvg(iconKey);
    setDirty(true);
  }

  function buildCalloutHtml(themeKey, iconKey) {
    const theme = getCalloutThemeObj(themeKey);
    const svg = getCalloutIconSvg(iconKey);
    return `
      <div class="callout-box" data-callout-theme="${theme.key}" data-callout-icon="${iconKey}">
        <div class="callout-title">
          <span class="callout-icon" contenteditable="false" title="點擊切換圖示或樣式">${svg}</span>
          <span class="callout-title-text">${theme.defaultTitle}</span>
        </div>
        <div class="callout-content">請在此輸入提示內容...</div>
      </div><p><br></p>
    `;
  }

  function initWysiwygToolbar() {
    document.querySelectorAll('.tool-btn[data-cmd]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const cmd = btn.dataset.cmd;
        const val = btn.dataset.val || null;
        document.execCommand(cmd, false, val);
        richEditor.focus();
        setDirty(true);
      });
    });

    // ---- Callout Style Picker Popover ----
    const btnInsertCallout = document.getElementById('btn-insert-callout');
    const calloutPopover = document.getElementById('callout-popover');
    const coPopModeTitle = document.getElementById('co-pop-mode-title');
    const coThemeGrid = document.getElementById('co-theme-grid');
    const coIconGrid = document.getElementById('co-icon-grid');
    const coPopThemeName = document.getElementById('co-pop-theme-name');
    const btnCloseCoPop = document.getElementById('btn-close-co-pop');
    const btnDeleteCo = document.getElementById('btn-delete-co');
    const btnConfirmInsertCo = document.getElementById('btn-confirm-insert-co');

    let pickerTheme = 'sky';
    let pickerIcon = 'info';
    let editingCalloutEl = null; // null = 插入模式, Element = 編輯現有提示框模式
    let savedEditorRange = null;

    function renderCalloutPickerUI() {
      coThemeGrid.innerHTML = '';
      CALLOUT_THEMES.forEach(t => {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = `co-theme-swatch${pickerTheme === t.key ? ' active' : ''}`;
        sw.style.background = t.bg;
        sw.style.borderColor = t.color;
        sw.title = t.label;
        sw.innerHTML = `<span style="width:12px;height:12px;border-radius:50%;background:${t.color};display:block;"></span>`;
        sw.addEventListener('click', (e) => {
          e.stopPropagation();
          pickerTheme = t.key;
          if (!editingCalloutEl) {
            pickerIcon = t.defaultIcon;
          } else {
            applyCalloutStyle(editingCalloutEl, pickerTheme, pickerIcon);
          }
          renderCalloutPickerUI();
        });
        coThemeGrid.appendChild(sw);
      });

      coIconGrid.innerHTML = '';
      CALLOUT_ICONS.forEach(ic => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `co-icon-btn${pickerIcon === ic.key ? ' active' : ''}`;
        b.title = ic.label;
        b.innerHTML = ic.svg;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          pickerIcon = ic.key;
          if (editingCalloutEl) {
            applyCalloutStyle(editingCalloutEl, pickerTheme, pickerIcon);
          }
          renderCalloutPickerUI();
        });
        coIconGrid.appendChild(b);
      });

      coPopThemeName.textContent = getCalloutThemeObj(pickerTheme).label;
    }

    function positionPopoverNear(anchorRect) {
      const popW = 316;
      const popH = 260;
      let left = anchorRect.left;
      let top = anchorRect.bottom + 8;
      if (left + popW > window.innerWidth - 16) {
        left = Math.max(16, window.innerWidth - popW - 16);
      }
      if (top + popH > window.innerHeight - 16) {
        top = Math.max(16, anchorRect.top - popH - 8);
      }
      calloutPopover.style.left = `${left}px`;
      calloutPopover.style.top = `${top}px`;
    }

    function openCalloutPopover(anchorEl, existingBox = null) {
      document.querySelectorAll('#rich-editor .callout-box.callout-selected').forEach(el => el.classList.remove('callout-selected'));
      editingCalloutEl = existingBox;
      if (existingBox) {
        existingBox.classList.add('callout-selected');
        pickerTheme = detectCalloutTheme(existingBox);
        pickerIcon = detectCalloutIcon(existingBox);
        coPopModeTitle.textContent = '🎨 切換提示框底色與圖示';
        btnDeleteCo.style.display = 'inline-flex';
        btnConfirmInsertCo.textContent = '完成';
      } else {
        // 記住目前游標選區，以便按下「插入提示框」時準確插入
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && richEditor.contains(sel.anchorNode)) {
          savedEditorRange = sel.getRangeAt(0).cloneRange();
        } else {
          savedEditorRange = null;
        }
        coPopModeTitle.textContent = '✨ 插入多變體提示框';
        btnDeleteCo.style.display = 'none';
        btnConfirmInsertCo.textContent = '插入提示框';
      }
      renderCalloutPickerUI();
      calloutPopover.classList.add('open');
      positionPopoverNear(anchorEl.getBoundingClientRect());
    }

    function closeCalloutPopover() {
      calloutPopover.classList.remove('open');
      document.querySelectorAll('#rich-editor .callout-box.callout-selected').forEach(el => el.classList.remove('callout-selected'));
      editingCalloutEl = null;
    }

    btnInsertCallout.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (calloutPopover.classList.contains('open') && !editingCalloutEl) {
        closeCalloutPopover();
      } else {
        openCalloutPopover(btnInsertCallout, null);
      }
    });

    btnCloseCoPop.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCalloutPopover();
    });

    btnConfirmInsertCo.addEventListener('click', (e) => {
      e.stopPropagation();
      if (editingCalloutEl) {
        closeCalloutPopover();
        return;
      }
      richEditor.focus();
      if (savedEditorRange) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedEditorRange);
      }
      insertHtmlAtCursor(buildCalloutHtml(pickerTheme, pickerIcon));
      closeCalloutPopover();
    });

    btnDeleteCo.addEventListener('click', (e) => {
      e.stopPropagation();
      if (editingCalloutEl && editingCalloutEl.parentNode) {
        editingCalloutEl.remove();
        setDirty(true);
      }
      closeCalloutPopover();
    });

    // 點擊編輯區內的提示框圖示或提示框標題空白處時，開啟樣式切換浮動面板
    richEditor.addEventListener('click', (e) => {
      const iconEl = e.target.closest('.callout-icon');
      const box = e.target.closest('.callout-box');
      if (iconEl && box) {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          // Shift+點擊圖示可快速循環切換下一個圖示
          const curIdx = CALLOUT_ICONS.findIndex(i => i.key === detectCalloutIcon(box));
          const nextIcon = CALLOUT_ICONS[(curIdx + 1) % CALLOUT_ICONS.length].key;
          applyCalloutStyle(box, detectCalloutTheme(box), nextIcon);
        } else {
          openCalloutPopover(iconEl, box);
        }
        return;
      }
      if (box && (e.target === box || e.target.classList.contains('callout-title'))) {
        e.stopPropagation();
        openCalloutPopover(box.querySelector('.callout-icon') || box, box);
        return;
      }
      if (!box && calloutPopover.classList.contains('open')) {
        closeCalloutPopover();
      }
    });

    // 點擊提示框外部自動關閉面板
    document.addEventListener('click', (e) => {
      if (!calloutPopover.classList.contains('open')) return;
      if (calloutPopover.contains(e.target) || btnInsertCallout.contains(e.target) || e.target.closest('.callout-icon')) return;
      closeCalloutPopover();
    });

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

    btnUploadImage.addEventListener('click', () => imageUploadInput.click());
    imageUploadInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) compressAndInsertImage(file);
      imageUploadInput.value = '';
    });
  }

  function insertHtmlAtCursor(html) {
    richEditor.focus();
    document.execCommand('insertHTML', false, html);
    setDirty(true);
  }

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
    saveStatusText.textContent = '正在壓縮圖片並轉為 Base64...';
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

        const base64Url = canvas.toDataURL('image/jpeg', 0.85);
        insertHtmlAtCursor(`<img src="${base64Url}" alt="操作截圖"><p><br></p>`);
        saveStatusText.textContent = '圖片已內嵌為 Base64（請記得點擊儲存段落）';
        showToast('🖼️ 圖片已壓縮並轉為 Base64 內嵌');
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // --------------------------------------------------------------------------
  // 9. 備份 JSON、還原預設與檔案匯入
  // --------------------------------------------------------------------------
  btnBackupJson.addEventListener('click', () => {
    saveCurrentSectionContent(false);
    const jsonStr = JSON.stringify(manualData, null, 2);
    downloadFile(jsonStr, '凱比教育手冊_完整編輯備份.json', 'application/json');
    showToast('💾 已下載完整 JSON 備份檔');
  });

  btnResetDefault.addEventListener('click', () => {
    if (!confirm('確定要清除本機已儲存的變更，並將前後台還原為原始 docs/ 預設手冊內容嗎？\n（未備份的修改將會遺失）')) {
      return;
    }
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    collapsedChapters = new WeakSet();
    collapsedSections = new WeakSet();
    manualData = normalizeData(window.DEFAULT_MANUAL_DATA || []);
    selectFirstAvailable();
    setDirty(false);
    renderTree();
    loadActiveContent();
    showToast('🔄 已還原為預設原始手冊內容（前台亦同步還原）');
  });

  btnImportFile.addEventListener('click', () => fileImportInput.click());

  fileImportInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target.result;
      try {
        let parsed = null;
        if (file.name.endsWith('.json')) {
          parsed = JSON.parse(content);
        } else if (file.name.endsWith('.html')) {
          const match = content.match(/window\.DEFAULT_MANUAL_DATA\s*=\s*(\[[\s\S]*?\]);/);
          if (match) parsed = JSON.parse(match[1]);
        }

        if (Array.isArray(parsed)) {
          manualData = normalizeData(parsed);
          selectFirstAvailable();
          saveCurrentSectionContent(false);
          loadActiveContent();
          showToast(`📁 已成功匯入「${file.name}」`);
        } else {
          alert('未能在該檔案中找到有效的手冊資料。');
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
  // 10. 深度安全過濾 (三層) ＋ 徹底移除後台入口之唯讀 HTML 產生器
  // --------------------------------------------------------------------------
  function buildSafeData() {
    const safeData = [];
    manualData.forEach(chapter => {
      const safeSections = [];
      (chapter.sections || []).forEach(sec => {
        const subs = sec.subsections || [];
        if (subs.length > 0) {
          const checkedSubs = subs
            .filter(u => u.checked === true)
            .map(u => ({
              id: u.id,
              title: u.title,
              contentHtml: u.contentHtml
            }));
          if (checkedSubs.length > 0) {
            safeSections.push({
              id: sec.id,
              title: sec.title,
              contentHtml: sec.contentHtml,
              subsections: checkedSubs
            });
          }
        } else if (sec.checked === true) {
          safeSections.push({
            id: sec.id,
            title: sec.title,
            contentHtml: sec.contentHtml,
            subsections: []
          });
        }
      });

      if (safeSections.length > 0) {
        safeData.push({
          id: chapter.id,
          title: chapter.title,
          badge: chapter.badge || 'Chapter',
          icon: chapter.icon || '📖',
          desc: chapter.desc || '',
          sections: safeSections
        });
      }
    });
    return safeData;
  }

  /**
   * 產出純淨唯讀版單一 HTML：
   * 1. 以深層過濾後的 safeData 替換 docs-data.js
   * 2. 徹底移除右上角「管理後台」入口按鈕、CSS 與任何 editor.html 連結
   */
  function buildReadOnlyHtml(templateHtml, safeData) {
    let html = templateHtml;

    // 1. 徹底移除所有標記的後台入口與密碼驗證鎖區塊（CSS、HTML 與 JS），確保廠商單檔免密碼直接閱讀
    html = html.replace(/\/\* ADMIN-ENTRY:START \*\/[\s\S]*?\/\* ADMIN-ENTRY:END \*\//g, '');
    html = html.replace(/<!-- ADMIN-ENTRY:START -->[\s\S]*?<!-- ADMIN-ENTRY:END -->/g, '');
    html = html.replace(/\/\* PASSWORD-GATE:START \*\/[\s\S]*?\/\* PASSWORD-GATE:END \*\//g, '');
    html = html.replace(/<!-- PASSWORD-GATE:START -->[\s\S]*?<!-- PASSWORD-GATE:END -->/g, '');
    // 二重保險：移除任何殘留的 editor.html 超連結
    html = html.replace(/<a[^>]*href=["'][^"']*editor\.html[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, '');

    // 2. 內嵌經安全過濾後的資料庫，並標記為匯出唯讀版（不受本機 localStorage 影響）
    const inlineDataScript = '<script>\n' +
      '// ==========================================================================\n' +
      '// 凱比教育手冊 · 廠商唯讀專用資料庫 (深度安全隔離：未授權章節與後台入口已徹底移除)\n' +
      '// ==========================================================================\n' +
      'window.__KEBBI_READONLY_EXPORT__ = true;\n' +
      'window.DEFAULT_MANUAL_DATA = ' + JSON.stringify(safeData) + ';\n' +
      '</' + 'script>';

    html = html.replace(/<script\s+src=["']docs-data\.js["']><\/script>/i, inlineDataScript);
    return html;
  }

  async function getTemplateHtml() {
    if (window.INDEX_TEMPLATE && typeof window.INDEX_TEMPLATE === 'string' && window.INDEX_TEMPLATE.length > 100) {
      return window.INDEX_TEMPLATE;
    }
    try {
      const resp = await fetch('index.html');
      if (resp.ok) return await resp.text();
    } catch (e) {
      console.warn('Fetch fallback failed:', e);
    }
    return '';
  }

  // 預覽授權版（同樣為純淨唯讀版，無後台按鈕）
  btnPreviewModal.addEventListener('click', async () => {
    saveCurrentSectionContent(false);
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
    const previewHtml = buildReadOnlyHtml(templateHtml, safeData);
    const blob = new Blob([previewHtml], { type: 'text/html' });
    window.open(URL.createObjectURL(blob), '_blank');
  });

  // 開啟匯出彈窗
  btnExportHtml.addEventListener('click', () => {
    saveCurrentSectionContent(false);

    let allowedChapters = 0;
    let allowedSections = 0;
    let allowedSubs = 0;
    let excludedItems = 0;

    manualData.forEach(ch => {
      let chHasAllowed = false;
      (ch.sections || []).forEach(sec => {
        const subs = sec.subsections || [];
        if (subs.length > 0) {
          const ok = subs.filter(u => u.checked).length;
          if (ok > 0) {
            chHasAllowed = true;
            allowedSections++;
            allowedSubs += ok;
          }
          excludedItems += (subs.length - ok);
        } else {
          if (sec.checked) {
            chHasAllowed = true;
            allowedSections++;
          } else {
            excludedItems++;
          }
        }
      });
      if (chHasAllowed) allowedChapters++;
    });

    exportSummaryText.innerHTML = `
      <b>已核准授權內容</b>：${allowedChapters} 個大章、${allowedSections} 節（含 ${allowedSubs} 個第三層小節）<br>
      <span style="color:#ef4444;"><b>安全過濾排除</b>：已徹底移除 ${excludedItems} 個未勾選項目</span><br>
      <span style="color:#059669;"><b>唯讀防護</b>：將自動移除「管理後台」入口與相關跳轉連結</span>
    `;

    exportModal.classList.add('active');
  });

  btnCloseExportModal.addEventListener('click', () => exportModal.classList.remove('active'));
  btnCancelExport.addEventListener('click', () => exportModal.classList.remove('active'));

  btnConfirmExport.addEventListener('click', async () => {
    saveCurrentSectionContent(false);
    const filename = exportFilenameInput.value.trim() || '凱比教育手冊_合作廠商版.html';
    const safeData = buildSafeData();

    if (safeData.length === 0) {
      alert('請至少勾選一個章節或小節才能進行匯出！');
      return;
    }

    try {
      const templateHtml = await getTemplateHtml();
      if (!templateHtml) throw new Error('未取得首頁範本內容 (index.html)');

      const finalHtml = buildReadOnlyHtml(templateHtml, safeData);
      downloadFile(finalHtml, filename, 'text/html');
      exportModal.classList.remove('active');
      showToast(`🚀 「${filename}」已成功匯出！`);
    } catch (err) {
      console.error(err);
      alert('匯出失敗：' + err.message);
    }
  });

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
