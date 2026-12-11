# 老師在範例報告上的批改整理

## 來源

本檔整理自本資料夾內三份帶有老師註解的 PDF，共 **57 則**註解：

| 檔案 | 註解數 | 內容性質 |
|---|---|---|
| `DB_designExample1_aboutWriting.pdf` | 16 | 寫作與排版 |
| `DB_designExample1_aboutDesign.pdf` | 25 | 資料庫設計與命名 |
| `DB_designExample2_comments.pdf` | 16 | 綜合（設計＋寫作） |

`DB115-1_project_exampleProposal.pdf` 與 `DB_designExample3.pdf` 沒有註解。

> 註解分兩種：螢光標記（含文字附註）與手寫筆跡。手寫筆跡指向的是 schema 圖裡的欄位，下表的「原本」欄位是對照圖片後填入的。

---

## A. 寫作風格

老師在這一類講得最重、而且重複講，是最需要注意的一項。

| 原本 | 老師建議 |
|---|---|
| 第一節用三層項目符號列出功能 | 「在整篇文件（甚至是任何文件）中，**能不用項目清單就不要用**。例如第一節把三層的項目符號改成一層，留下功能概述底下那層就好，剩下的用寫作文的方式分段落寫就好，**盡可能地寫有段落、有前後文的文章**，不要用太多項目清單」 |
| `若作為舉辦者：發…` | 「這種冒號也是一種項目清單的語氣，就把它拿掉，然後加幾個字讓它看起來像文章」 |
| `：USER、STUDY_GROUP…` | 「像這種冒號，就請改成『，分別是』，讓整份文件讀起來像文章」 |
| `一、系統介紹` | 「直接寫 `\section{系統分析}` 就好，讓『一、』變成『1』」 |
| `Oct 6, 2023` | 「加入作者的姓名，日期改寫 **2023 年 10 月 6 日**」 |
| `I'm in`（全形引號） | 「寫「I'm in」，把引號加上去不要用全形標點」 |
| `～`（波浪號） | 「到」 |
| `varchar（15）` | 「`varchar (15)`，**半形**」 |
| `Not Null Unique` | 「`Not Null, Unique`」（要有逗號） |
| `：USER、` | 「**USER 應該要改成程式碼字體**，其他也是」 |

---

## B. 文件結構

| 原本 | 老師建議 |
|---|---|
| 「系統介紹」「使用對象與場景」分散兩處 | 「把這一段跟簡介那段合併，放進 Section 1.1」 |
| `一、系統介紹` 底下沒有分層 | 「第一節裡面放兩個 subsection，系統介紹和系統功能概述」 |
| `1. ER Diagram` 用項目符號 | 「在這一節放三個 subsection，不要用項目符號」 |
| 讀書會時段規則寫在後面的 data dictionary | 「**要避免讀者在讀某一段的時候必須往後翻到後面才能理解**這一段的內容（如果非如此不可，就要註明這個細節會在後面哪裡說明）…就應該在這裡直接說明開放時間是 8--21、一個時段一小時…」 |
| business rule 寫成 data dictionary 的 footnote | 「**Data dictionary 本身不應該有 business rule 的說明**，請就把那個 footnote 拿掉，總之把 business rule 都移到系統分析」 |
| 系統設計寫到 UI 風格 | 「風格這太細節啦，要也是出現在**設計**，不會出現在**分析**」 |

---

## C. 圖表

| 原本 | 老師建議 |
|---|---|
| 直接放 ER diagram，圖前沒有文字 | 「圖看起來挺好的，但**需要有文字在圖的前面**，說 ER diagram 在圖 1，裡面有四個 entity，分別是什麼…有四個 relationship，分別是什麼。**每個 entity 或 relationship 有哪些 attributes、各是什麼意思也都要講**」 |
| 直接放 schema diagram | 「**要先有文字說明有六個 relation，分別是從 ER diagram 的哪來的，誰是 primary key 誰是 foreign key**…然後 schema diagram 如圖 2」 |
| 圖 1 字太小 | 「原則上**一張圖裡面的字應該要至少是內文的字的 2/3 大**。以這個標準看，圖 1 的字太小了…如果是我，我會調整圖 1 的結構，**讓圖本身更接近正方形**，這樣字就會變大」 |
| 圖 2 解析度不足 | 「圖 2 太糊了，應該弄清楚一點」 |
| schema 圖箭頭交疊 | 「有些箭頭疊在一起了，**讓讀者得要猜是指向哪，看得頗為費力**。應該試著盡量讓箭頭不要重疊」 |
| 第一欄過寬 | 「去做一些合併儲存格，這樣第一欄不用這麼寬」 |
| 表格樣式不一致 | 「跟前三張表比：1. 圖表標題 2. `On Update` 往左移 3. 橫線的粗細和上下間距」 |
| 空的 `Referential triggers` 區塊 | 「**沒有的話就不用這一塊啦**」「怎麼連上面的線都不見了 XD 總之沒有 trigger 的話就拿掉吧」「拿掉」（連講三次） |
| 「各個資料表的 data dictionary」 | 「**六個表合起來是一份 data dictionary**，所以這裡改說是『欄位相關資訊』吧」 |

---

## D. 命名

註解數量最多的一類。老師的總原則：

> 總之～～**文件的目的就是讓人看了就懂。盡力寫得愈清楚愈好**～～

### 欄位命名

| 原本 | 老師建議 | 理由 |
|---|---|---|
| `Username` | `User_name` | — |
| `Max`（STUDY_GROUP） | `User_max` 或 `Size_limit` | 「讓**資訊量多一點**」 |
| `Time`（PARTICIPANT） | `Participation_time` / `Registration_time` / `Join_time` | — |
| `Time`（COURSE） | `Lecture_time` | — |
| `Time`（BOOKING，存 8/9/10） | `Event_period` 或 `Event_hour` | 「存的是 8 9 10 這種內容，寫 `Event_period` 或 `Event_hour` 會比 `Event_time` 好」 |
| `Building` | `Building_id` 或 `Building_name` | — |
| `Floor` | `Floor_number` | — |
| `Number` | `Room_number` | — |
| `Max`（CLASSROOM） | `Capacity` 或 `Size` | — |
| `Teacher` | `Instructor_id` 或 `Instructor_name` | — |
| `Department` | `Department_id` 或 `Department_name` | — |
| `Teacher_name`（COURSE） | `Instructor_name` | — |
| `User_id`（STUDY_GROUP 的擁有者） | `Owner_id` | 「**意義才會一看就懂**」 |
| `Booking_date` / `Booking_time` | `Create_date`/`Create_time` 或 `Event_date`/`Event_time` | 「**看不出是新增預約的那個時間，還是活動要舉辦的時間**」（其實一個 `Create_time` 用 timestamp 就好） |

### 表名與一致性

| 原本 | 老師建議 |
|---|---|
| `Paticipant`（拼錯） | 「叫 **Participation** 比較好」 |
| `STUDY_GROUP` | 「可以把讀書會改叫共學活動，**`STUDY_GROUP` 改成 `STUDY_EVENT`**」 |
| `User` / `Study_group` 大小寫混用 | 「relation 的名字要不要全大寫是都可以，但**至少要整份文件統一**」 |
| `Roles`（結尾有 s） | 「特別加了 s，**是可以複數個嗎**？如果是，那是這欄位 multi-valued 還是打算如何？如果不是，把 s 拿掉吧」 |

### 中文說明也要精確

| 原本 | 老師建議 |
|---|---|
| 「授課教師」 | 「**如果是 id 那就寫授課教師編號，不然就寫授課教師姓名**，其他依此類推」 |
| 「預約日期」 | 「是**新增一筆預約的日期**，還是**要辦讀書會的日期**？應該要寫得讓人一下就看得出來」 |

---

## E. 資料型別與 Domain

| 原本 | 老師建議 |
|---|---|
| `Roles` 用 `char`，domain 是 `{User, Admin, Moderator}` | 「如果是 `char` 那就是**一個字元**，後面 domain 就不能是超過一個字元。如果是 `'U' 'A' 'M'` 那就要寫清楚各字元代表什麼意思，不然就直接寫 `varchar (20)` 之類的」 |
| `varchar(10)` 搭 `{In_Progress, Finished}` | 「`In_progress` 超過 10 個字元了吧，這樣不就**違反 `varchar(10)`**？是說何不寫 `ongoing` 就好？」 |
| domain 寫 `{8-21}` | 「**沒有大括號**」（範圍值不用大括號，列舉值才用） |
| 課程時間型別是 `date` | 「這個課程時間說是 `date`，**預計是存什麼**？蠻不容易想像的」 |
| `Content` 未說明是否選填 | 「`Content` 是選填的嗎？如果是，在 business rule 要講」 |
| `char（9）` | 「Data dictionary 裡面還是有**全形括號**」 |

---

## F. 設計本身

| 議題 | 老師的話 |
|---|---|
| **缺少系統管理員角色** | 「系統的角色最起碼也會有個系統管理員（在 data dictionary 也有提到），**不然那些 Course、Classroom 等等的資料表的內容不知道是由誰新增修改刪除**。data dictionary 還有提到 Moderator，也不知道是什麼」 |
| **核心概念是活動還是組織** | 「在本系統中『讀書會』是被設定成活動而非組織，但讀書會這個名稱本來就比較像是組織…造成蠻多閱讀理解上的困擾」 |
| 同上，影響主鍵設計 | 「如果一個讀書會是一場活動而非一個組織，那 `BOOKING` 就**只要 `Group_id` 跟 `Booking_time` 當 primary key 就好**…不管怎樣，**系統分析應該要寫清楚到底是哪種設計**，後面也要相對應地寫清楚」 |
| 同上，應在系統分析交代 | 「看到後面會理解這系統的設計是即使都是一樣的人，要新增一次聚會時都要重新新增一個讀書會…**這種資訊在系統分析就要寫清楚**」 |
| **欄位搬移的 trade-off** | 「這樣調動也不是不可以，但會有相對應的優點跟缺點，優點是透過 `BOOKING` 就能查詢每間教室已經被預約的時段，**缺點是 data redundancy 跟沒有 normalization**。以這個題目的規模來說，normalization 的優點可能大一點」 |
| 建議簡化 | 「考慮到每次活動的預約都要是連續的，直接在 `STUDY_GROUP` 裡面記錄開始和結束的時段，**把 `BOOKING` 整張表拿掉，可能更有效率**」 |
| **時段設計二擇一** | 「(A) 規定時段要連續，並且存幾點開始幾點結束，或 (B) 說明時段無須連續、存若干個整數、這些整數代表什麼意思。**不論是哪一個，這種 business rule 都請在「系統分析」就寫清楚**」 |
| 彈性考量 | 「一個預約只能預約一小時，是嗎？但即使如此，未來感覺也很可能會改規則…如果希望系統有彈性，**改成 `Start_time` 和 `End_time` 比較好**」 |
| **正規化分析** | 「（for 期末專案要求）**應該加入 normalization 的相關分析**」 |

---

## 統整檢查清單

寫完後逐項對照：

### 寫作
- [ ] **項目清單降到最少**，改用有段落、有前後文的文章（老師重複強調，最重要）
- [ ] 沒有「冒號 + 條列」的語氣，改成「，分別是…」
- [ ] 標題用 `\section{}` 自動編號，不要手寫「一、」
- [ ] 日期用「2026 年 10 月 29 日」格式，並有作者姓名
- [ ] 括號、引號一律半形（特別檢查 data dictionary）
- [ ] 資料表名、欄位名一律用程式碼字體
- [ ] `Not Null, Unique` 有逗號

### 結構
- [ ] 每節有適當的 subsection，不用項目符號代替層次
- [ ] **business rule 全部寫在「系統分析」**，data dictionary 裡沒有規則說明或 footnote
- [ ] 讀者不需往後翻就能理解當下段落；若必要，註明細節在後面何處
- [ ] 「分析」不寫 UI 風格等設計細節

### 圖表
- [ ] 每張圖**前面**有文字說明：有幾個 entity／relation、分別是什麼、attribute 的意義、誰是 PK／FK
- [ ] **圖內文字 ≥ 內文的 2/3 大**；必要時調整圖的長寬比使其接近正方形
- [ ] 圖夠清晰不糊
- [ ] 箭頭不重疊
- [ ] 表格欄寬合理（可合併儲存格）、各表樣式一致（標題、對齊、線粗細與間距）
- [ ] 沒有內容的 `Referential triggers` 區塊要整塊刪除
- [ ] 用詞正確：整份叫 data dictionary，單張表叫「欄位相關資訊」

### 命名
- [ ] 每個欄位名看了就懂，資訊量足（`Name`→`User_name`、`Max`→`Capacity`）
- [ ] 時間欄位分得出「建立時間」與「事件發生時間」
- [ ] 存整數時段用 `_period`／`_hour`，不要用 `_time`
- [ ] id 與 name 分清楚（`Instructor_id` vs `Instructor_name`），中文說明同步精確
- [ ] 表名大小寫全文件統一
- [ ] 欄位名的 `s` 有意義（multi-valued），否則拿掉
- [ ] 沒有拼字錯誤（`Paticipant`）

### 型別與 Domain
- [ ] 型別裝得下 domain 的所有值（`varchar(10)` 裝不下 `In_Progress`）
- [ ] `char(n)` 的 domain 長度與 n 相符，單字元代碼要說明各代表什麼
- [ ] 列舉值用大括號，**範圍值不用**
- [ ] 日期／時間型別說清楚存的是什麼
- [ ] 選填欄位在 business rule 註明

### 設計
- [ ] 角色涵蓋**誰維護各資料表**（系統管理員／業務經營者）
- [ ] 核心概念（活動 vs 組織）在系統分析就定義清楚，命名與主鍵設計一致
- [ ] 刻意的設計取捨要寫出優缺點（查詢效率 vs 冗餘與正規化）
- [ ] 有 normalization 分析
- [ ] 設計保留合理彈性（如用 `Start_time`／`End_time` 而非固定一小時）
