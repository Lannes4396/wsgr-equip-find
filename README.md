# WSGR Equipment Finder — 战舰少女R装备识别器

战舰少女R装备识别器————网页版：模型训练见[equip-find-model](https://github.com/Lannes4396/equip-find-model)，本仓库只调用 ONNX 模型，部署为静态网页。

---

## 1. 环境

Node.js 20 及以上，依赖见 `package.json`。

## 2. 资源

模型、检索库、图标与 ORT 运行时体积大且随版本更新，不随仓库分发，托管在任意可公开访问的静态存储上。

前端只依赖 `manifest.json`（含各文件的 URL、size 与 sha256），启动时按它加载并校验。托管在对象存储、静态站点或部署分支上都可以，只要 manifest 与资源支持 CORS。

## 3. 配置

复制 `.env.example` 为 `.env`：

- `VITE_MANIFEST_URL`：构建时写进包里的 manifest 完整地址，唯一必填项；
- `VITE_BASE_PATH`：部署子路径，子目录部署时填 `/<仓库名>/`；
- `VITE_MANIFEST_DEV`：置 1 时开发环境也读上面的地址，默认读本地 `public/assets/manifest.json`；
- `R2_*` 四项：只有使用仓库自带的发布脚本时才需要，改用其他方式上传资源时留空。

## 4. 开发

```bash
npm run sync     # 把资源同步到 public/assets，开发可见
npm run dev      # 本地开发，读 public/assets 里那一份
npm run build    # 类型检查 + 构建
npm run test     # 单元测试
```

开发环境不读远端：`dev` 把 `public/assets` 挂在 `/assets/` 下，改完训练产物跑一次 `sync` 就生效，不需要先发布。要确认线上那一份，用 `npm run build && npm run preview`，或设 `VITE_MANIFEST_DEV=1` 后起 `dev`。

## 5. 资源同步与发布

```bash
npm run sync     # 从训练产物、图标、星级底图生成带 sha256 的资产与 manifest
npm run publish  # 上传到 R2，最后覆盖 manifest
```

`sync` 读 `assets.config.json` 里的来源目录，产物写进 `public/assets/`，写之前清空这个目录，所以它始终只含 manifest 引用的那一套；`publish` 是仓库自带的一份 Cloudflare R2 实现，换成其他托管方式时，`sync` 产出的文件列表照样适用，前端不用改。

## 6. 部署

构建产物可以部署到任意静态托管。
