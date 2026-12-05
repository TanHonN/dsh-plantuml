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

在仓库根目录运行 `npm run pack:local`。命令会先构建客户端，再生成 `dist/dsh-plantuml-<版本>.tgz`，覆盖同版本的本地安装包。

本地验证最终安装包时，先运行 `npm run check`，再运行 `npm run pack:local` 和 `node scripts/check-package.js`。

正式发布前保留真实 DSH 试装：在测试配置中用安装包的绝对路径添加插件，打开「插件 → dsh-plantuml → PlantUML 渲染」，保存所选方式并确认设置页样例能出图；再用 [README 示例](../README.md#安装和配置)确认会话和内建侧栏 Markdown 预览实际渲染。CI 的隔离安装不启动 DSH，不能替代此步骤。

发布到 npm 时，使用有发布权限的 npm 账户运行 `npm publish ./dist/dsh-plantuml-<版本>.tgz --access public`，然后核对 npm 注册表的 `latest` 版本及安装包。
