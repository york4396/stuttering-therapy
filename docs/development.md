# 本地开发与发布

## 网页版

使用 Node.js 22.12 或更高版本和 npm。在项目根目录运行以下命令。

```sh
npm ci
npm run dev
```

- `npm run build` 生成静态站点 `dist/` 和可离线打开的 `慢慢说.html`。
- `npm run preview -- --port 4173 --strictPort` 在本机预览构建结果。
- `npm test` 重新构建并用本机 Chrome 运行 Playwright 测试。

[练习内容](../src/content.ts) · [日常素材](../src/materials/) · [更多练习](../src/path.ts) · [首页插画](illustration.md)

## 安卓构建

使用 JDK 17、Gradle 8.13、Android SDK Platform 36 和 Build Tools 35.0.0。设置 `ANDROID_HOME` 或复用 `.android-build/sdk`。

首次构建需要联网获取 [sherpa-onnx 和中文识别模型](../android/src/main/assets/licenses/voice.txt)。[准备脚本](../scripts/offline-recognition.mjs) 校验文件后会缓存到本地。

直装版用原生窗口配置个人密钥，经 Android Keystore 加密后存入应用私有空间。请勿把密钥写入源码、构建参数或网页。验证通过 DeepSeek 的 `GET /user/balance` 查询账户可用状态。发送或重试时由安卓直连 `POST /chat/completions`，使用 `deepseek-flash` 非思考模式。仅携带场景、开场白、最近 100 轮内成功的在线对话和本轮文字。网页及 Play 版保留预设引导。

自动测试使用模拟响应，不需要密钥。真机验证时可用虚构信息说「我周六和小林去苏州」，接着说「改到周日」，然后问「我和谁、哪天去哪里」。确认回复沿用更正后的时间。重启后检查密钥仍为已配置，断网时可改用预设。

- `npm run android` 生成直装版 `慢慢说.apk`。构建需要原版签名，缺失或不匹配时会停止。请从安全备份恢复签名材料，勿提交到仓库。
- `npm run android:play` 生成备用的 `慢慢说-Play.aab`。Play 版使用独立的应用标识和签名，数据与直装版分开保存。

## 检查与发布

1. 运行 `npm test`、`node --test android/*.test.mjs` 和 `android/gradlew -p android testDirectReleaseUnitTest`。
2. 确认 [更新仓库](../android/repository.json) 配置正确，将待发布代码提交并推送到 `main`，确保工作区干净。
3. 在有原版签名的 Mac 上登录 GitHub CLI，运行 `node scripts/android-release.mjs` 或双击 [安卓发布更新.command](../安卓发布更新.command)，输入「发布」确认。

[发布脚本](../scripts/android-release.mjs) 核对仓库与提交，构建并签名 APK，运行升级检查和离线页面测试，发布到 GitHub Releases 后核对标签与文件摘要。升级测试模拟网页存储，麦克风、耳返和安装流程仍需真机验证。

仅在本机测试时，可用 [USB 覆盖安装](../安卓一键更新.command) 或 [局域网下载](../安卓扫码下载.command)。
