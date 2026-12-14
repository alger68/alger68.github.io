# 會考基地（alger68.github.io）

116 國中教育會考親子雙視角總基地：提供小孩每日三步驟打卡、四大核心學習入口與半年路線圖，同時提供大人跨站進度總覽、全站本機資料一鍵備份／還原與每週陪讀指引。

## 本機預覽與測試

```bash
# 執行單元測試（Node 20+）
node --test tests/*.test.mjs

# 啟動本機靜態伺服器預覽
python3 -m http.server 8000
```

## 目錄地圖

### 教育總基地與模組
- `/` (`index.html`)：會考總基地首頁（小孩「今日學習」／大人「陪看總覽」雙視角）
- `/jhsee/` (`jhsee/index.html`)：舊版會考基地網址相容導向頁（自動轉址至 `/`）
- `/tools/` (`tools/index.html`)：原首頁自主學習工具集（番茄鐘、不規則動詞、單字記憶、隨機問答、舊版錯題本）
- `/assets/css/hub.css`：會考總基地樣式表（支援手機／桌面與淺色／深色模式）
- `/assets/js/config.js`：總基地設定（會考日期、各學習網站路徑與階硯筆記網址）
- `/assets/js/hub.js`：首頁互動邏輯（倒數計時、三步驟打卡、雙視角切換、跨站總覽、備份／還原）
- `/assets/js/progress-adapter.js`：唯讀跨站 `localStorage` 進度摘要讀取器
- `/assets/js/backup-manager.js`：白名單學習資料 JSON 匯出／驗證／還原模組
- `/quiz-bank/`：自主學習工具集使用的題庫 JSON
- `/tests/`：Node 內建測試套件（`node --test tests/*.test.mjs`）
- `/docs/`：技術設計與架構文件

### 同網域子站入口（獨立 GitHub Pages 專案）
- `/JHSEE-All-Subjects/`：116 會考大冒險（全科闖關與模擬考）
- `/JHSEE-English-Adventure/`：會考英文每日冒險（250 天課程與題本下載）
- `/JHSEE-Study-Planner/`：會考讀書計畫（模考診斷、弱點追蹤與課程筆記）

### 保留之個人／活動與非會考頁面（請勿刪除或更動路徑）
以下既有頁面均完整保留原網址運作，未列於首頁導覽中：
- `fruitclub-christmas-2026/`
- `greece-guide/`
- `greece-journal/`
- `danke-sandy/`
- `melon-15/`
- `peach-13/`
- `peanut-birthday/`
- `peanut-birthday-card/`
- `breakfast-ordering-system.html`
- `1031.html`
- `1226.html`
- `power-design-360/`
- `stock-research/`
- `race-walking.html`
