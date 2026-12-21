# Course Canary

Course Canary 是一款可安装到桌面和手机的课程规划应用。第一阶段支持课程管理、作业与考试、日历和公告导入、改期记录和应用内提醒。界面使用英文，无需学校账号、付费服务或 AI 密钥。

## 本地运行

需要 Node.js 22.13 或更新版本、npm，以及支持 IndexedDB 的现代浏览器。在仓库根目录执行以下命令。

```sh
npm ci
npm run dev
```

打开终端显示的本机地址，默认端口为 `3000`。首次进入 **Today** 可选 **Import calendar**、**Add manually** 或 **Try demo**。

要测试安装和离线重开，先停止开发服务器，再运行生产版本。

```sh
npm run build
npm start
```

生产版本会在安全环境中注册 Service Worker。使用 localhost 或 HTTPS，首次联网访问并等待应用资源缓存完成，再测试离线刷新。安装方式见 **Settings → Install Course Canary**。iOS 可用 Safari 的“分享 → 添加到主屏幕”。外部课程网站和提交页面仍需要网络。开发与生产测试建议使用不同端口或浏览器配置，以免旧缓存干扰。

## 三分钟演示

1. **0:00–0:40** 选择 **Try demo**，在 **Today** 查看今晚的 CS 101 作业，点开详情比较正常截止和晚交截止。打开右上角铃铛查看即将到期的任务和 Sorting Visualizer 的改期记录。演示数据按启动当天生成，演示链接不用于实际提交。
2. **0:40–1:15** 进入 **Calendar**，在明天找到 MATH 201 的期中考试，确认起止时间和 Newton Hall, Room 204。桌面默认按周展示，手机默认按日展示。返回 **Today** 勾完今日任务，刷新检查完成状态，再取消勾选。**Clear demo** 可移除所有虚构记录。
3. **1:15–2:15** 使用 **Import → Calendar file** 下载并导入 [sample.ics](public/sample.ics)。点 **Preview import**，确认课程映射、时间和备注，再点 **Confirm import**。用相同的 **Calendar source** 重复导入，应只保留一条记录。把下载副本的 `20261225T180000` 修改为 `20261227T180000`，保留 UID，重新导入并核对新旧时间。示例给出纽约时间周五至周日的改期，界面会换算成设备时间。超出首页时间范围的任务可在 **Assignments** 中找到。
4. **2:15–3:00** 选择 **Import → Announcement**，粘贴 `CS 101 Lab 3 is due Friday at 8 PM.` 和示例地址 `https://example.edu/submit/lab3`，勾选该地址也用于提交。在 **Possible duplicate** 中选择要合并的记录，核实日期和时间后保存。点开任务检查说明页和提交链接。最后在 **Settings** 中修改提醒提前量和浅色或深色主题。

## 数据与限制

- 课程与任务保存在当前浏览器、当前站点的 IndexedDB 中。换设备、浏览器、域名或端口不会自动同步。清除站点数据会删除记录。请勿把私密日历订阅地址、账号密码、令牌或学生信息提交到仓库。
- 导入使用文件或粘贴文本的本地快照。更新需重新导入。日历文件上限 5 MiB，重复日程仅处理明确列出的起始日期，不展开整个重复规则。英文公告按规则预填，可能需要人工纠正日期、地点和课程。
- 未指定时间的记录显示 **Time TBD**。提醒只在应用打开时通过铃铛显示。默认提前一天和一小时提醒，同一任务同时只显示一次。改期后重新计算，完成、逾期或没有具体时间的任务不再提醒。
- **Marked complete by me** 只改变个人完成状态。第一阶段未连接学校平台，不会自动确认提交。账号同步、后台推送、教学大纲分析、成绩计算和 AI 学习计划留待后续阶段。

## 代码与测试

Next.js App Router 和 TypeScript 负责页面与交互，Tailwind CSS 与 CSS Modules 负责布局和主题。入口为 [app/page.tsx](app/page.tsx)，界面组件位于 [components](components)。日期、导入、任务更新和存储各自独立，详见[数据库结构与模块 API](docs/data.md)。

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
```

单元测试使用 Node.js 测试运行器与 tsx。Playwright 端到端测试自动启动生产服务器。已有兼容的 Chromium 时可跳过浏览器安装，在 Linux 上运行 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:e2e`。

## 吉祥物

[统一组件](components/Mascot.tsx) 按活动选择原图分离出的透明 PNG。开发模式访问 `/studio` 可预览全部造型，生产模式不开放该页面。可用浏览器模拟 390 和 1440 像素宽度并切换系统深浅主题，核对轮廓、白色细节与配件。

| 参考 | 资源 | 使用情境 |
| --- | --- | --- |
| A | [focus.png](public/mascots/focus.png) | 蓝色耳机，仅开发预览 |
| B | [reminder.png](public/mascots/reminder.png) | 金色怀表，到期或改期提醒 |
| C | [campus.png](public/mascots/campus.png) | 薄荷绿背包，初次使用与课程设置 |
| D | [help.png](public/mascots/help.png) | 眼镜和铅笔，审核导入内容 |
| E | [celebration.png](public/mascots/celebration.png) | 珊瑚色围巾，勾完今日最后一项后短暂出现 |
| F | [planner.png](public/mascots/planner.png) | 日历挎包，日常摘要与日历 |
