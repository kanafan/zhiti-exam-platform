# 知题 · 职业考试刷题平台

按照本目录《产品需求说明.md》实现的第一版网页软件，支持电脑和手机。

## 本机运行

要求 Node.js 24.16+。项目使用 React + Vite、Express 和 SQLite，原始Word在独立线程提取，无需 Microsoft Word / LibreOffice。

```powershell
npm ci
npm run setup -- --sample --save-access
npm run build
npm start
```

访问 http://127.0.0.1:3000 。初次初始化创建管理员并生成随机密码；使用 `--save-access` 时写入被 Git 忽略的 `.local-access.txt`。重复初始化不会重置已有密码。正式服务器不要使用 `--save-access`，使用环境变量 `ADMIN_PASSWORD` 或在安全终端读取一次性生成的密码。

`--sample` 从两份真实旧版 `.doc` 解析200题并建立管理员的私有草稿；不会自动公开。登录后进入“我的题库”校对第59、184、187题，修正内容或逐项确认保留原文后“确认入库”。普通用户与管理员都可以自行上传Word。申请公开后，管理员在管理后台审核，才会出现在题库广场。

开发时运行 `npm run dev`，默认仍仅监听本机。生产预览使用 `npm start`，不要将开发服务器公开到互联网。

## 已实现

- 注册登录、scrypt密码存储、HttpOnly会话Cookie、CSRF校验、登录限流。
- 职业/等级/科目分类、公共广场、个人题库、管理员分类创建和公开审核。
- `.doc` / `.docx` 配对或同文件导入、后台解析任务、原文件复核下载。
- 题型/题号答案匹配、草稿编辑、问题导航、错误阻止入库、原文疑点确认。
- 原卷模拟、多个同科目题库组合、自选题量/题型/分值、去重、跨等级确认与冲突拦截。
- 服务端评分、限时考试、保存续答、单题提交、幂等交卷、题目与成绩快照。
- 成绩详情、历史记录、错题掌握与重练、独立收藏、账号间数据隔离。
- 桌面和手机响应式界面、真实空状态、错误反馈和加载状态。
- Docker单机部署配置、Nginx配置、在线备份、哈希及恢复完整性验证。

## 测试

```powershell
npm test
npm run build
npm run test:browser
```

浏览器测试在临时数据库中完成全流程，不污染本机使用数据。Windows默认使用已安装的Chrome；其他环境先安装Playwright Chromium，或设置 `CHROME_PATH` 为已有浏览器路径。测试截图位于 `test-results/`（不纳入Git）。

## 目录

- `server/`：认证、API、SQLite、Word解析和任务线程。
- `src/`：React页面与响应式样式。
- `scripts/`：初始化、备份和恢复。
- `tests/`：核心接口、解析器、DOCX与浏览器验收。
- `deploy/`、`compose.yaml`、`Dockerfile`：部署模板。
- `docs/部署与运维.md`：上线、备份与恢复步骤。
- `docs/开发与验收说明.md`：数据模型、接口、验收结果及边界。
- `题库/`：正式题库存放位置。按等级（如 `高2` 至 `高10`）分类保存题库原始 Word 文件及其配套材料；新增或更新正式题库时应放入此目录。
- `data/`：本地数据库及上传原文件，不纳入Git。
- `题库样例/`、`research/`：客户原样例与既有结构验证资料，源文件保留不改动。
- `服务器配置/`：客户本地服务器资料，不纳入Git或镜像。

## 部署状态

本机开发与验收已完成；远程服务器连接方式由用户稍后提供。尚未连接或修改服务器、配置线上HTTPS、做目标服务器资源压测。完整上线需在目标服务器进行导入与答题并发资源检查、域名/HTTPS配置、异机备份和恢复演练。

## 已知范围

第一版支持单选与判断；多选、主观题、复杂图片/公式/嵌套表格需后续样本验证。样例标准版本为2001年，不等于考试年份；未编造题目解析，也未审核原答案的知识正确性。

依赖参考：[SQLite VACUUM INTO](https://www.sqlite.org/lang_vacuum.html)、[word-extractor](https://www.npmjs.com/package/word-extractor?activeTab=dependents)。
