# 课程运营多端原型工作台（Course Ops Prototype Workbench）

面向产品评审、交互演示与研发交付的多端可交互原型工作台，覆盖 **PC 管理后台（22 个页面态）** 与 **用户端小程序（16 个页面态）**，共计 **38 个页面态** 与 **5 条完整业务流程**。

## 在线体验

- GitHub Pages 在线访问：[https://lulu1373.github.io/course-ops-prototype-workbench/](https://lulu1373.github.io/course-ops-prototype-workbench/)

## 核心能力

- **多端一体化演示**：PC 管理后台与用户端小程序一键切换，支持多窗口尺寸、自适应缩放与零闪烁切页。
- **全链路 Flow 流程图**：5 条完整业务主链路覆盖全部 38 个页面态，支持单路径决策开关视图与正交 SVG 全分支平铺视图（菱形决策节点、悬停路径高亮、跟鼠标缩放与拖拽平移），点击任意节点直达实机页面。
- **画布可视化修订**：开启「画布修订」后可直接点击页面元素修改文案、显隐状态、颜色与批注（在线版保存于浏览器 `localStorage`，本地模式实时写入 `proposals/`），一键生成变更单与 AI 改源码提示词。

## 本地运行

```bash
npm install
npm run start
# 访问 http://127.0.0.1:4170
```

重新构建静态站点（GitHub Pages `/docs` 目录）：

```bash
npm run build:pages
```
