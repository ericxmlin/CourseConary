# 本地数据库与模块 API

本文记录第一阶段的本地数据结构。V3 沿用原有 IndexedDB 并新增可选的账号服务。课程链接、成绩和学习计划使用可选字段，已有记录无需重建。账号迁移、加密存储、备份和回滚见 [V3 部署指南](v3.md#storage-backups-and-rollback)。

## IndexedDB

[lib/storage.ts](../lib/storage.ts) 使用 `idb` 打开 IndexedDB。本地应用选择 `course-canary`，GitHub Pages 演示选择 `course-canary-pages`，结构版本均为 `1`。对象仓库 `planner` 用固定键 `local` 存储一份 `{ data: Data, version: number }`。其中 `version` 是该份数据的写入版本，与数据库结构版本独立。

| 模块调用 | 行为 |
| --- | --- |
| `await connect()` | 返回初始快照 `data`、异步写入函数 `save` 和释放连接的 `close`。两个版本都默认跟随系统主题，并提前一天和一小时提醒。本地应用从空列表开始，在线演示仅在首次创建记录时写入示例周。 |
| `await save(next)` | 在一次读写事务中校验版本并写入整份数据。其他标签页已写入时拒绝覆盖，重新加载后再操作。 |
| `close()` | 关闭当前数据库连接。 |

完整定义见 [lib/types.ts](../lib/types.ts)。表格中的问号表示可选字段。

| 类型 | 字段与约束 |
| --- | --- |
| `Data` | `courses: Course[]`、`tasks: Task[]`、`changes: Change[]`。另有按分钟计的 `leads: number[]`，默认 `[60, 1440]`，空数组关闭提醒。`theme` 取 `system`、`light` 或 `dark`，`started` 记录是否完成首次设置。 |
| `Course` | `id`、`code`、`name`、`color` 为字符串，`demo?` 标记虚构课程。删除前须先移走或删除关联任务。 |
| `Task` | `id` 为本地标识，`courseId` 引用课程。`title`、`notes` 为字符串。`kind` 取 `Assignment`、`Quiz`、`Project`、`Midterm` 或 `Final`。`due` 表示正常截止或考试开始，`end?` 表示结束，`late?` 表示晚交截止，`location?` 可填房间或会议链接。`done` 与 `confirmed` 分别表示个人完成和平台确认，`sources` 保存来源列表，`demo?` 标记虚构记录。 |
| `Source` | `type` 取 `Manual`、`Calendar`、`Announcement` 或 `Demo`。`name` 标识来源，`externalId?` 保留外部标识，`originalTime?`、`zone?` 和 `passage?` 保存原始时间、时区和参考文本。`url?` 是来源页，`submissionUrl?` 是提交地址。 |
| `Change` | `taskId` 引用任务，`before` 和 `after` 保留新旧时间，`at` 为记录改期时的 ISO 时间戳。 |

## 导入和更新

[lib/imports.ts](../lib/imports.ts) 的解析函数仅返回待审核数据，不写数据库。

| 函数 | 输入和结果 |
| --- | --- |
| `parseCalendar(text, sourceName)` | 用 ical.js 解析日历字符串，返回 `Candidate[]`。读取 VEVENT 的 DTSTART 或 VTODO 的 DUE。同一文件中同一事件优先使用较高 SEQUENCE，忽略已取消条目。缺 UID 或无法读取时抛出错误。 |
| `parseAnnouncement(text, url)` | 用 chrono-node 和规则预填英文公告，返回一个 `Candidate`。需提供有效 HTTP(S) 来源。 |
| `findMatch(tasks, task)` | 返回 `{ exact?, possible }`。以日历来源名、UID 和可选 RECURRENCE-ID 匹配同一事件。近似标题仅作为合并候选，排除演示数据。 |
| `applyImport(data, task, mergeId?)` | 返回新 `Data`。同源同标识自动定位既有记录，其他来源由学生选择 `mergeId`。更新保留本地 ID、个人备注、完成和确认状态，并合并来源。 |
| `reschedule(data, task)` | [lib/fields.ts](../lib/fields.ts) 按任务 ID 新建或替换记录，只有原有任务的实际时间改变才新增改期历史。 |

`Candidate` 含 `task`、`warnings` 和可选的 `courseCode`。预览阶段可以缺少课程或日期，必须先在表单中补齐。逐条确认或跳过后，最后一步才调用 `save` 提交整批变更。关闭未完成的审核会丢弃本批草稿。再次导入时请保持来源名称一致。导入新快照不会自动删除文件中缺失或取消的旧任务。

## 时间与提醒

带时刻的日期存为含时区偏移或 Z 的 ISO 字符串，显示时换算至设备时区。仅有日期时存 `YYYY-MM-DD`，不跨区换日，也不推断截止时刻。表单经 `localField` 和 `toInstant` 转换，未修改的原始时刻保留精度。遇到夏令时跳过或重复的本地时间，需要核对提示。

[lib/time.ts](../lib/time.ts) 中的 `now` 统一传 Unix 毫秒时间戳。

- `dayOf(due)`、`clock(due)`、`formatDue(due)` 和 `remaining(due, now)` 分别返回本地日期、时间、完整显示文本和剩余时长。`compareTasks(a, b)` 将待定时间排在当天明确时刻之后。
- `groupOf(due, now)` 返回 Overdue、Today、Tomorrow、Upcoming 或 Later。Upcoming 覆盖本地日期后第 2 至 7 天。仅有日期时到次日才算逾期。列表另将已完成任务归入 Completed。
- `reminderLead(task, leads, now)` 返回已触发的最小提前量或 `undefined`。`reminders(tasks, leads, now)` 依当前时间和最新截止时间筛选、去重并排序。不会排入后台通知队列。
- [lib/demo.ts](../lib/demo.ts) 的 `demo(now)` 生成标记为虚构的课程、任务及改期记录。同一应用内，示例和个人记录共用一个快照。演示记录带有 `demo` 标记，不参与导入匹配。
- `withoutDemo(data)` 移除示例及相关历史，保留个人记录和偏好。清空后仍然保留 `local` 键，重新加载不会再次添加示例。
- `withDemo(data, now)` 先保留个人数据，再追加新一周的课程、任务和改期历史。首次试用和重置使用相同逻辑。

## 静态演示的资源范围

[构建脚本](../scripts/build-demo.mjs) 通过 `NEXT_PUBLIC_DEMO_PATH` 设置项目路径 `/CourseConary`。Service Worker 根据自己的注册范围定位首页、脚本、字体、图标和示例文件，只更新对应前缀下的缓存。浏览器按来源共享存储权限，路径和数据库名称用于避免同名数据冲突，无法在同源项目间提供安全隔离。
