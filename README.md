# WSGR Equipment Finder — 战舰少女R装备识别器

战舰少女R装备识别器————网页版：模型训练见[equip-find-model](https://github.com/Lannes4396/equip-find-model)，本仓库只调用 ONNX 模型，部署为静态网页。

---

## 1. 环境

Node.js 20 及以上，依赖见 `package.json`。

## 2. 资源

Assets：模型、检索库、图标与 ORT 运行时因体积大、随版本更新，不随仓库分发，统一托管于可公开访问的静态存储。

前端仅依赖 manifest.json（含各文件的 URL、size 与 sha256）完成加载与校验。

托管位置任意（对象存储 / 静态站点 / 部署分支），只需保证 manifest 与资源支持 CORS。

## 3. 配置

复制 `.env.example` 为 `.env`：

- `VITE_MANIFEST_URL`：manifest 的完整地址，唯一必填项；
- `VITE_BASE_PATH`：部署子路径，子目录部署时填 `/<仓库名>/`；
- `R2_*` 四项：仅当使用仓库自带的发布脚本时需要，改用其他方式上传资源时留空即可。

## 4. 开发

```bash
npm run dev      # 本地开发
npm run build    # 类型检查 + 构建
npm run test     # 单元测试
```

## 5. 资源发布

资产的约定是：文件名带内容哈希，manifest 最后覆盖。仓库自带一份 Cloudflare R2 的实现：

```bash
npm run sync     # 从训练目录同步产物，生成带 sha256 的 manifest
npm run publish  # 上传到 R2，最后覆盖 manifest
```

换成其他托管方式时，`sync` 生成的 manifest 与资产列表仍然适用，只需用对应工具上传；前端不需要任何改动。

## 6. 部署

构建产物可以部署到任意静态托管。

## 7. 模型接口

- 检测：输入 `[1,3,640,640]`（RGB /255，114 灰补边），输出 `[1,4+C,8400]`，前 4 通道为 `cx,cy,w,h`；
- 分类：输入 `[N,3,256,256]`，输出 `[N,512]` 已 L2 归一化的嵌入，与 `embedded.bin` 点积检索。

