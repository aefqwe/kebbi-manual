import { defineConfig } from 'vitepress'

export default defineConfig({
  title: "凱比機器人教育訓練手冊",
  description: "最完整的凱比機器人操作指南與 Roflow 專案設計說明",
  lang: 'zh-TW',
  cleanUrls: true,
  themeConfig: {
    nav: [
      { text: '首頁', link: '/' },
      { text: '第一章 認識凱比', link: '/ch1/1-1' },
      { text: '第二章 開始使用', link: '/ch2/2-1' },
      { text: '第三章 Roflow', link: '/ch3/3-1' },
      { text: '第四章 常見問題', link: '/ch4/4-1' }
    ],
    sidebar: [
      {
            "text": "第一章 認識凱比與 Roflow",
            "collapsed": false,
            "items": [
                  {
                        "text": "1.1 凱比在日照中心的角色",
                        "link": "/ch1/1-1"
                  },
                  {
                        "text": "1.2 Roflow 是什麼？",
                        "link": "/ch1/1-2"
                  },
                  {
                        "text": "1.3 凱比內建功能與 Roflow 的核心差異",
                        "link": "/ch1/1-3"
                  }
            ]
      },
      {
            "text": "第二章 開始使用凱比",
            "collapsed": false,
            "items": [
                  {
                        "text": "2.1 硬體與按鍵功能",
                        "link": "/ch2/2-1"
                  },
                  {
                        "text": "2.2 基本操作與設定",
                        "link": "/ch2/2-2"
                  },
                  {
                        "text": "2.3 故障排除與檢驗工具",
                        "link": "/ch2/2-3"
                  }
            ]
      },
      {
            "text": "第三章 開始使用 Roflow",
            "collapsed": false,
            "items": [
                  {
                        "text": "3.1 Roflow 使用準備與須知",
                        "link": "/ch3/3-1"
                  },
                  {
                        "text": "3.2 使用已部署專案 (凱比端操作)",
                        "link": "/ch3/3-2"
                  },
                  {
                        "text": "3.3 設計 Roflow 專案 (網頁端編輯)",
                        "link": "/ch3/3-3"
                  },
                  {
                        "text": "3.4 從模板課程與 AI 生成開始",
                        "link": "/ch3/3-4"
                  },
                  {
                        "text": "3.5 專案建立與流程設計基礎步驟",
                        "link": "/ch3/3-5"
                  },
                  {
                        "text": "3.6 核心模組設計與管理規範",
                        "link": "/ch3/3-6"
                  },
                  {
                        "text": "3.7 實作演練與現場執行指引",
                        "link": "/ch3/3-7"
                  }
            ]
      },
      {
            "text": "第四章 常見問題與故障排除",
            "collapsed": false,
            "items": [
                  {
                        "text": "4.1 常見問題排除 QA",
                        "link": "/ch4/4-1"
                  }
            ]
      }
],
    search: {
      provider: 'local',
      options: {
        locales: {
          root: {
            translations: {
              button: {
                buttonText: '搜尋手冊內容',
                buttonAriaLabel: '搜尋手冊內容'
              },
              modal: {
                noResultsText: '找不到相關結果',
                resetButtonTitle: '清除搜尋',
                footer: {
                  selectText: '選擇',
                  navigateText: '切換',
                  closeText: '關閉'
                }
              }
            }
          }
        }
      }
    },
    docFooter: {
      prev: '上一節',
      next: '下一節'
    },
    outline: {
      level: [2, 3],
      label: '本頁目錄'
    },
    footer: {
      message: '凱比機器人教育訓練手冊',
      copyright: 'Copyright © 2026 Serene Care. All Rights Reserved.'
    }
  }
})
