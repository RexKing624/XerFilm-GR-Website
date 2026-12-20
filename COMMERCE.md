# XerFilm 商业化 V1.0 · 测试分支

本分支保留现有 Vue 3 网站、免费固件、社区和工作室，新增配色商店、商品详情、支付结果、兑换、邮箱找回、管理员后台及中英日三语政策页面。

后端独立维护于私有仓库 `RexKing624/XerFilm-Backend`，使用 TypeScript / Hono / Workers / D1 / 私有 R2 / Stripe Checkout / Resend。前端不包含作者签名密钥、付费母包或生成逻辑。

## 本地

先启动独立后端，端口 8789，配置其本地 D1、R2 和已有作者签名配置。

```sh
npm ci
npm ci --prefix studio
npm run dev -- --port 5196
```

Vite 的 commerce API 代理指向本地后端，原有统计 API 仍采用原配置。也可使用 `.env.example` 的 `VITE_COMMERCE_API_URL` 指定独立 API，构建时注入；留空为同源。

- `/store`：商店与货币切换。
- `/store/:slug`：商品、样片、兼容性、版本及阅读确认。
- `/redeem`：先查兑换码，再按状态激活、下载、更新或显式迁移。
- `/recover`：购买邮箱验证，15 分钟一次性找回链接。
- `/success`：使用当前浏览器订单访问凭证查询；仅 success URL 不能取码。
- `/admin`：独立付费系统后台；生产必须由 Cloudflare Access 认证。
- `/legal/*`：三语条款、隐私、退款、授权与特商法表记。真实经营者信息有明确待填标记。

管理员商品与价格是实际 API / D1 操作，支持签名母包和版本上传、样片上传、套装、订单与邮件重试、批量码、设备及迁移管理、含审计的 CSV 导出。具体接口见后端文档。

## 测试

原网站 `test:downloads`、`test:original-restore`、构建及 SEO 检查继续保留。

```sh
XERFILM_ACCEPTANCE_FILE=/absolute/path/to/backend/private/e2e-access.json npm run test:commerce
```

自动化后端必须使用后端 `setup-e2e.mjs` 生成的独立测试密钥和测试 D1/R2；前端以 `VITE_COMMERCE_API_URL=http://127.0.0.1:8790` 在 5197 启动。不得将 5196 的手工验收作者配置用于自动化。

浏览器测试使用独立的 Chrome 无头进程，不读取日常浏览器的登录数据。
CI 如要运行此测试，应生成仅供隔离测试的 D1/R2 和测试签名配置，不得加载生产密钥。

## 部署

现在仅做隔离测试，**没有修改生产域名，也没有启用真实收款**。

GitHub Pages 不适合运营电商：
https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits

已提供 Cloudflare Pages 配置 `wrangler.pages.jsonc` 和 `_headers`；其默认 SPA fallback 处理商店等客户端路径。迁移前须保留原有固件静态文件、SEO 页面、品牌和 Studio 产物，并核对所有下载校验值。切换正式域名须另行确认。

当前 R2 未开通，Stripe Test Mode / Resend 密钥未配置。因此完整作者包交付可在本地验收；云端隔离预览只验证页面、后台和授权数据库，明确提示交付未配置，不伪装支付成功或邮件已发送。
