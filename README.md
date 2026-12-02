# WSGR Equipment Finder — 战舰少女R装备识别器

战舰少女R装备识别器———网页版：模型训练见[equip-find-model](https://github.com/Lannes4396/equip-find-model)，本仓库只调用 ONNX 模型，部署为静态网页。

---

## 1. 环境

Node.js 20 及以上，依赖见 `package.json`。

## 2. 资源

模型、检索库、图标与 ORT 体积大且随版本更新，不随仓库分发，前端依赖 `manifest.json`，启动时加载并校验资源。

可托管在对象存储、静态站点或部署分支，需要 manifest 与资源支持 CORS。网页提供模型、检索库、图标的下载（不含ORT）。

## 3. 配置

复制 `.env.example` 为 `.env`：

- `VITE_MANIFEST_URL`：构建时写进包里的 manifest 完整地址，唯一必填项；
- `VITE_BASE_PATH`：部署子路径，子目录部署时填 `/<仓库名>/`；
- `VITE_MANIFEST_DEV`：置 1 时开发环境也读上面的地址，默认读本地 `public/assets/manifest.json`；
- `R2_*` 四项：只有使用仓库自带的发布脚本时才需要，改用其他方式上传资源时留空。

## 4. 开发

```bash
npm run sync     # 将资源同步到 public/assets
npm run dev      # 本地开发
npm run build    # 类型检查 + 构建
npm run test     # 单元测试
```

## 5. 资源同步与发布

```bash
npm run sync     # 生成带 sha256 的资产与 manifest
npm run publish  # 上传到 R2，最后覆盖 manifest
```

## 6. 部署

构建产物可以部署到任意静态托管。

## 7. 数据与许可

装备数据和贴图来自于舰R百科，战利品兑换指南来自于NGA论坛。舰R百科的文本按 **CC BY-NC-SA**（署名-非商业性使用-相同方式共享）使用，`equip.json` 属于其衍生数据，转载时须署名 <https://www.zjsnrwiki.com/wiki>、以相同方式共享、不得商用。

- 《战舰少女R》的名称与美术资源版权归幻萌网络。本项目为免费分享的辅助工具，与幻萌网络无从属或合作关系。

