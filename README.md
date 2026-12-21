# Course Canary

*One place to see what’s due, what changed, and where to submit.*

**[在线体验 Course Canary Demo →](https://ericxmlin.github.io/CourseConary/)**　手机或电脑浏览器直接打开，无需注册、安装 Node.js、连接学校账号或配置 API 密钥。

今晚的编程作业什么时候交？老师把项目延期到了哪天？明早在哪间教室考试？打开 **Quick tour**，用 3 门虚构课程、7 项任务试一遍。你可以修改日期、勾选完成、查看日历，刷新后接着用。记录保存在当前浏览器。

[![Course Canary 桌面版 Today，包含今晚的两项任务、下次考试、月历与改期记录。点击打开互动演示](docs/images/today.png)](https://ericxmlin.github.io/CourseConary/)

[三分钟体验](#三分钟体验) · [使用自己的课程](#使用自己的课程) · [导入与改期实测](#导入与改期实测) · [本地运行](#本地运行) · [开发与发布](#开发与发布) · [当前边界与路线图](#当前边界与路线图)

## 三分钟体验

Course Canary 帮学生把课程日历、教学网站和 Gradescope 公告里的任务放进同一张清单。界面采用英文，本文保留按钮原名，方便对照操作。

第一次打开[在线演示](https://ericxmlin.github.io/CourseConary/)会直接进入 **Today**。点击页面上方的 **Quick tour** 可跳到以下三个场景，也可以自行浏览。

| 想确认的事 | 在演示中试一试 |
| --- | --- |
| 今晚最先交什么 | 打开 **Lab 3: Binary Search**。比较 **Due** 和 **Late cutoff**，再勾选 **Marked complete by me**。回到首页，观察下一项任务和提醒的变化。 |
| 哪项作业改期了 | 选择 **What changed?** 或点右上角铃铛。在 **Recent changes** 找到 **Sorting Visualizer**，核对原时间和新时间。 |
| 明天去哪里考试 | 选择 **Find the exam room**，直接跳到考试当天。打开 **MATH 201 · Midterm Exam**，查看起止时间、复习范围和教室 Newton Hall, Room 204。 |

再勾完今天剩下的任务，小黄鸟会短暂庆祝。刷新页面后勾选仍在，庆祝不会重播。取消勾选即可把任务放回待办清单。

<p align="center">
  <a href="docs/images/today-mobile.png"><img src="docs/images/today-mobile.png" width="31%" alt="手机首页显示下一项任务和改期提示"></a>
  <a href="docs/images/reminders.png"><img src="docs/images/reminders.png" width="31%" alt="提醒面板列出即将到期的任务和项目的新旧截止日期"></a>
  <a href="docs/images/agenda.png"><img src="docs/images/agenda.png" width="31%" alt="深色模式下的手机日程，显示期中考试时间和教室"></a>
</p>

截图使用固定的示例日期。实际演示按首次打开当天和设备时区生成，几天后再来可能看到逾期任务。

- **Reset demo** 以今天为起点重新生成示例周，清除对示例的修改和勾选。
- **Clear demo** 移除虚构课程、任务及其改期记录。刷新不会重新添加。想再试一次，可在欢迎页或 **Settings** 中选择 **Try demo**。
- 两项操作都会保留你单独创建或导入的记录。写在示例任务里的备注属于该示例。请用虚构内容试填公开演示。

## 使用自己的课程

### 录入第一项任务

1. 在 **Courses → Add course** 填写课程编号和名称，选一个方便识别的颜色。也可以直接点 **Add task**，在 **Course** 下选择 **+ New course**。
2. 选择 **Assignment**、**Quiz**、**Project**、**Midterm** 或 **Final**，填写标题和日期。考试可填开始、结束时间以及教室或线上会议链接。普通作业可单独填写晚交截止时间。
3. 将老师的说明页填在 **Source URL**，把交作业的页面填在 **Submission URL**。例如，作业要求在 Canvas，提交入口在 Gradescope，两个链接可以同时保留。
4. 保存后点任务标题可查看备注、来源、改期历史，或选择 **Edit task** 和 **Delete**。要删除课程，先移走或删除关联任务。

**提交前要看平台回执。** 只有提供提交地址时才显示 **Go to submission**。手动打勾只表示自己标记完成，当前版本不会代交作业或验证学校平台的提交状态。演示里的平台链接仅供展示。

### 找到任务和提醒

| 入口 | 用法 |
| --- | --- |
| **Today** | 首先看下一项任务和剩余时间。清单按逾期、今天、明天、后天至第 7 天分组，已完成项单独列出。用 **All courses** 筛选课程。 |
| **Assignments** | 查找更远的任务和已完成项。导入的日期在首页范围之外时，可在这里查看。 |
| **Calendar** | 桌面默认周视图，手机默认日议程。切换 **Day / Week**，点日期跳转，点 **Today** 回到今天。桌面首页的小月历也能直接打开某一天。 |
| **铃铛 → Reminders** | 查看临近任务和改期记录。已完成、已逾期或没有具体时间的任务不会触发定时提醒。 |
| **Settings** | 选择跟随系统、浅色或深色主题。提醒可提前 15 分钟、1 小时、3 小时、1 天、3 天或 1 周，可多选，全部取消即关闭。 |

默认提前 1 天和 1 小时提醒，同一任务同时只列一次。改期后按新时间重算。**提醒只在应用打开时显示**，关掉页面不会收到后台推送。

## 导入与改期实测

下面用同一份实验作业试验两个场景。建议先点 **Clear demo**，方便区分演示记录和自己导入的记录。桌面端的 **Import** 在左侧栏，手机端在页面顶部。

### 把周五的截止时间改到周日

1. 进入 **Import → Calendar file**，点 [Download sample calendar](https://ericxmlin.github.io/CourseConary/sample.ics) 下载示例。文件也在仓库的 [public/sample.ics](public/sample.ics)。
2. 选择文件，保留来源名 `Canvas`，点 **Preview import**。检查课程 **CS 101**、任务 **Lab 3** 和时间，写一条个人备注，再点 **Confirm import**。多条事件可逐项纠正或跳过，最后一步才会写入。
3. 保持 **Calendar source** 不变，再导入一次。预览应显示 **Existing event**，确认后仍只有一条任务。文件名可以变，来源名和事件 UID 用于识别同一条记录。
4. 用纯文本编辑器修改下载副本中的那一行，保留 UID 和其余内容，保存为 `.ics` 后再次导入。

```diff
-DTSTART;TZID=America/New_York:20261225T180000
+DTSTART;TZID=America/New_York:20261227T180000
```

预览会并列显示 **Previous** 和 **Imported**。确认后查看任务、日历和改期历史，原来的备注和完成状态会保留。示例用纽约当地时间，周五 18:00 改到周日 18:00。换算到北京时间分别是周六和周一 07:00。只有日期的事件显示 **Time TBD**，不会擅自补成深夜截止。

### 合并来自另一个平台的公告

进入 **Import → Announcement**，粘贴以下英文示例。

```text
CS 101 Lab 3 is due December 27, 2026 at 7:30 PM EST.
```

在 **Source URL** 填入虚构地址 `https://example.edu/submit/lab3`，勾选 **This is also the submission link**，点 **Preview import**。

在 **Possible duplicate** 中选中刚才的 Lab 3。对照原文、旧时间和新时间，手动确认最后采用的日期与时刻。保存后打开任务，可同时找到原来的课程说明链接和新提交地址。如果只是同名作业，保留 **Keep as a separate task**。以上示例地址不接收实际提交。

## 本地运行

仓库包含第一阶段可安装网页应用的源码。推荐安装 [Node.js 24 LTS](https://nodejs.org/) 和 [Git](https://git-scm.com/)。首次安装依赖需要联网。

```sh
git clone https://github.com/ericxmlin/CourseConary.git
cd CourseConary
npm ci
npm run dev
```

打开终端显示的地址，通常为 [http://localhost:3000](http://localhost:3000)。本地版首次启动会进入欢迎页，可选 **Import calendar**、**Add manually** 或 **Try demo**。修改代码后网页自动刷新，按 Ctrl+C 停止。

### 安装到设备与离线使用

在线演示已提供可安装的生产版。要在本机验证安装和离线访问，先停止开发服务器，再执行以下命令。

```sh
npm run build
npm start
```

使用 HTTPS 或 localhost 打开页面。浏览器支持安装时，进入 **Settings → Install Course Canary**，或使用浏览器菜单。iPhone 和 iPad 可在 Safari 选择“分享 → 添加到主屏幕”。第一次联网打开后，等待页面资源缓存完成，再断网刷新。查看和编辑本地记录无需联网，外部课程网站和提交页面仍需要网络。

**数据位置与隐私**　课程、备注和提醒设置保存在当前浏览器的 IndexedDB。在线演示和本机应用使用各自的数据库，设备之间不会自动同步。清除站点数据、关闭隐私窗口或更换浏览器可能导致记录无法恢复。公开演示与该账号的其他 GitHub Pages 项目共享网站来源，建议只用示例资料。请勿把私密订阅链接、学校凭据、真实成绩或学生资料提交到仓库。

## 开发与发布

### 项目结构

| 模块 | 代码与职责 |
| --- | --- |
| 页面与交互 | [app/page.tsx](app/page.tsx) 管理导航、弹窗和保存流程。[组件目录](components) 包含首页、课程、日历、导入审核和任务编辑。 |
| 演示 | [lib/demo.ts](lib/demo.ts) 按设备时间生成示例和改期记录。[DemoGuide](components/DemoGuide.tsx) 将导览按钮连接到实际任务。 |
| 时间与提醒 | [lib/time.ts](lib/time.ts) 使用 Luxon 处理本地日期、时区、倒计时和提醒。[lib/fields.ts](lib/fields.ts) 校验时间和链接。 |
| 导入与去重 | [lib/imports.ts](lib/imports.ts) 使用 ical.js 读取日历，使用 chrono-node 和规则解析英文公告，保留来源和原始时间。 |
| 数据与并发 | [lib/types.ts](lib/types.ts) 定义数据模型。[lib/storage.ts](lib/storage.ts) 通过 IndexedDB 事务保存，阻止旧标签页覆盖新修改。详见[数据库结构与模块 API](docs/data.md)。 |
| 外观与离线 | Next.js、React、TypeScript、Tailwind CSS 与 CSS Modules 构建页面。[manifest](app/manifest.ts) 和 [Service Worker](public/sw.js) 负责安装与离线资源。 |

### 测试

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
```

[单元与应用测试](tests) 覆盖时区、夏令时、改期、去重、跨平台合并、完成状态、离线刷新及多标签页写入冲突。Playwright 会自动启动生产服务器。Linux 上已有兼容 Chromium 时，可设置 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium` 跳过浏览器下载。

### 复现 GitHub Pages 演示

```sh
npm run build:demo
npm run test:demo
python3 -m http.server 3111 --bind 127.0.0.1 --directory out
```

静态文件输出到 `out/CourseConary/`。测试和上述手动预览需要 Python 3，测试会自行启动并关闭临时服务器。最后一行执行后打开 [http://127.0.0.1:3111/CourseConary/](http://127.0.0.1:3111/CourseConary/)，注意仓库名称的拼写与大小写。切回 Next.js 生产服务器前重新运行 `npm run build`。

[Checks](https://github.com/ericxmlin/CourseConary/actions/workflows/checks.yml) 在推送和拉取请求上执行常规检查。[Online demo](https://github.com/ericxmlin/CourseConary/actions/workflows/pages.yml) 在 `main` 上的应用更新后构建并测试静态站点，部署到 GitHub Pages，再对公开地址运行[桌面和手机浏览器测试](demo-tests/pages.spec.ts)。只修改 Markdown 或 `docs/` 不会重新部署。工作流也可通过 **Run workflow** 手动触发。

### 吉祥物与界面状态

六个造型来自同一张角色参考图。[Mascot 组件](components/Mascot.tsx) 根据当前活动选择透明 PNG。在开发模式打开 [本地造型预览](http://localhost:3000/studio) 可以检查全部造型，生产版不提供该画廊。

| <img alt="蓝色耳机" src="public/mascots/focus.png" width="95"> | <img alt="金色怀表" src="public/mascots/reminder.png" width="95"> | <img alt="薄荷绿背包" src="public/mascots/campus.png" width="95"> | <img alt="眼镜与铅笔" src="public/mascots/help.png" width="95"> | <img alt="珊瑚色围巾" src="public/mascots/celebration.png" width="95"> | <img alt="日历挎包" src="public/mascots/planner.png" width="95"> |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 专注学习，开发预览 | 到期与改期提醒 | 欢迎与课程设置 | 导入审核 | 完成今日任务 | 首页与日历 |

## 当前边界与路线图

- **数据来源**　日历文件和粘贴的公告都是快照。老师改期后需要重新导入或手动修改。没有连接 Canvas、Gradescope 或学校账号。
- **解析范围**　单个日历文件最大 5 MiB。重复事件只导入明确列出的日期，不展开整套重复规则。再次导入不会自动删除旧任务。英文公告有歧义时需要对照原文校正。
- **设备与通知**　目前提供响应式网页和 PWA，支持深浅主题。尚未提供跨设备同步、独立原生安装包或关闭页面后的提醒。
- **后续计划**　优先验证学校授权的数据更新渠道，再推进账号同步和后台通知。教学大纲分析、成绩测算及 AI 学习计划仍在后续阶段。
