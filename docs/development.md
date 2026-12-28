# 开发指南

## 项目结构

- **Host** 负责注册插件路由、读写配置并调用 PlantUML 命令、JAR 或服务端。[Host 源码](../src/host/)
- **Web Client** 注册会话围栏、侧栏 Markdown 预览和配置页。会话和侧栏共用图形卡片。图像预览、草稿、队列、视口和导出各由独立模块处理。[客户端入口](../src/client/plugin.js) · [图形卡片](../src/client/card.js) · [配置页](../src/client/settings.js)
- **插件配置与资源** 包含 DSH 加载配置、图标和本地化资源。插件入口、发布文件与构建脚本由包清单声明。[加载配置](../config/cordis.patch.yml) · [资源目录](../assets/) · [包清单](../package.json)
- **测试** 覆盖客户端注册、草稿与队列、导出、侧栏围栏识别、Host 路由及渲染后端。[测试目录](../test/)

## 构建与验证

1. 在仓库根目录运行 `npm install`，安装开发依赖。
2. 修改客户端源码后，运行 `npm run build:client` 更新发布入口。[客户端构建脚本](../scripts/build-client.js) · [客户端构建产物](../dist/client.js)
3. 运行 `npm run check`，验证构建产物与源码一致，检查语法并运行测试。

要运行真实 JAR 测试，可将 `DSH_PLANTUML_TEST_JAR` 设为本机 PlantUML JAR 的绝对路径后执行 `npm run check`。

## 持续集成

[CI 工作流](../.github/workflows/ci.yml)在面向 `main` 的 PR 和推送到 `main` 时，于 Ubuntu 24.04 使用 Node.js 22 和 `npm ci` 安装依赖。它先运行 `npm run check`，防止打包重建客户端时掩盖未提交的构建产物，再打包并通过 `node scripts/check-package.js` 隔离安装，验证包名、版本、Cordis 配置、Host 与 Web Client 入口和资源。

CI 使用固定版本并校验 SHA-256 的 PlantUML JAR，通过 Java 21 分别验证 CLI 与 JAR；缺少任一渲染依赖会让检查失败。PlantUML Server 模式使用本地测试服务，不依赖公网 PlantUML 服务。CI 只验证，不上传试装包或发布。

## 打包

在仓库根目录运行 `npm run pack:local`。命令会先构建客户端，再生成 `dist/dsh-plantuml-<版本>.tgz`，覆盖同版本的本地安装包。**本地包仅供试装，不得上传为正式 GitHub Release 附件或直接发布到 npm。**

本地验证最终安装包时，先运行 `npm run check`，再运行 `npm run pack:local` 和 `node scripts/check-package.js`。

正式发布前保留真实 DSH 试装：在测试配置中用安装包的绝对路径添加插件，打开「插件 → dsh-plantuml → PlantUML 渲染」，保存所选方式并确认设置页样例能出图；再用 [README 示例](../README.md#安装和配置)确认会话和内建侧栏 Markdown 预览实际渲染。CI 的隔离安装不启动 DSH，不能替代此步骤。

## 正式发布

1. **确认版本和提交。** 将版本改动合入 `main` 后，在 GitHub 的 **Actions → Release → Run workflow** 中选择 `main`、`publish`，填写与所选提交中包清单一致的 `v<版本>`。不要手工创建 Release 或上传附件。
2. **构建并验证一次。** [Release 工作流](../.github/workflows/release.yml)复用 [CI 验证](../.github/workflows/verify.yml)，从运行时选定的 `main` 提交执行检查、真实渲染测试和隔离安装；只有检查通过的归档会交给发布任务。
3. **发布同一份归档。** 工作流核对归档的 SHA-256 后创建 GitHub Release。npm 任务从该 Release 下载附件，只有它与验证阶段的 SHA-256 一致，才使用 npm Trusted Publishing 发布。不接管已有 Release，也不替换已有附件；手工创建 Release 不会触发 npm 发布。

npm 接受发布后，工作流最多等待约两分钟，回查公开版本并比对摘要。若仍返回 `404`，只提示尚未公开可见，不重复发布。稍后在同一工作流选择 `verify-only`，填写已有 Release 的 tag，可只回查摘要，不发布。若 GitHub Release 已成功而 npm 任务确实失败，应重跑原工作流中失败的任务，不要另开一次正式发布。
