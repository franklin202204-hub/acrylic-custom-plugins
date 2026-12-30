# 参与贡献 / Contributing

感谢你愿意改进这些插件。为了保持插件稳定、避免破坏用户现有流程，请按下面的方式提交变更。

## 提 Issue

- 说明使用的插件和版本（见各插件 `README.md`）。
- 写清复现步骤、输入文件类型/结构（**不要上传真实客户订单、客户姓名、SKU 等隐私数据**）。
- 提供 Illustrator 版本、Windows 版本、报错截图或报错文字。

## 提 Pull Request

1. Fork 本仓库。
2. 从 `main` 新建分支，例如 `fix/caption-font-fallback` 或 `feat/outline-option`。
3. 完成修改并在 Windows + Adobe Illustrator 中实际运行验证。
4. 更新对应插件的 `README.md`；涉及行为变化时同步更新根目录 `README.md`。
5. 发起 Pull Request，说明改动目的、影响范围、测试方式和测试结果。

`main` 分支受保护，不接受直接推送；所有修改通过 PR 合入。

## 代码约定

- 插件是 Adobe ExtendScript（`.jsx`），请保持 ES3 兼容写法：使用 `var`、`function`，不要使用 `let` / `const`、箭头函数、模板字符串、`Array.prototype.includes` 等较新语法。
- 入口文件以 `#target illustrator` 开头；界面文案保持简体中文，与现有插件风格一致。
- 不要引入新的第三方依赖；需要新增文件时，确保同目录依赖关系在 `README.md` 中写明。
- 不要把本地绝对路径、个人目录、客户订单数据、内部批次路径、授权码或任何密钥提交进仓库。
- 保持插件**无需授权码/验证码**即可使用。

## 发布约定

- 版本号按各插件独立维护；仓库 Release 统一汇总。
- ZIP 安装包由维护者构建并挂在 Releases，不提交到 Git 仓库。
- 发布前需在 Illustrator 中完成入口加载、界面构建和一次完整流程验证。
