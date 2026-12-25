# 贡献与分支管理

本仓库采用 [Gitflow](https://nvie.com/posts/a-successful-git-branching-model/)，以 `main` 为发布分支，`develop` 为日常集成分支。仅正式版本使用 `vX.Y.Z` 标签。提交原创代码和文档时请确认可以按 [MIT](LICENSE) 许可分发，引用第三方材料请附来源及许可。

## 首次使用

从 [GitHub](https://github.com/hktkzyx/AgariSnap) 克隆仓库或自己的 Fork，按[开发指南](docs/guides/development.md)准备依赖。Ubuntu 环境可安装发行版的 `git-flow` 包，在仓库内运行 `make gitflow`。脚本按已有远端分支恢复主线，远端没有 `develop` 时从 `main` 创建本地分支。未安装扩展时也可按下表使用原生 Git。

| 分支 | 从哪里分出 | 合并去向 |
| --- | --- | --- |
| `feature/m1-01-hand-editor` | develop | develop |
| `bugfix/duplicate-stick` | develop | develop |
| `release/0.1.0` | develop | main，创建 `v0.1.0`，把发布修正合回 develop |
| `hotfix/0.1.1` | main 上的发布点 | main，创建补丁标签并合回 develop。有活跃 release 时同步修复到该分支 |

## 日常开发

以 M1-01 为例。工作区干净后从 develop 开始，分支名用小写英文和连字符。每个提交只处理一个目的。

```sh
git switch develop
git flow feature start m1-01-hand-editor
# 完成编辑，检查差异，按文件暂存并提交
make check
git status --short
```

有托管仓库时提交到目标分支的 PR，使用[检查单](.github/pull_request_template.md)。本地协作也可在所有提交就绪后运行 `git flow feature finish m1-01-hand-editor`。两种合并方式选一种。原生 Git 等价流程是从 develop 用 `git switch -c feature/m1-01-hand-editor` 创建，完成后切回 develop 并用 `git merge --no-ff feature/m1-01-hand-editor` 合并。

## 发布与修复

1. 发布负责人从 develop 执行 `git flow release start 0.1.0`。更新前后端版本、[变更记录](CHANGELOG.md)和[发布检查单](docs/templates/release.md)。候选分支只收发布必要的修复。
2. 核对检查结果后执行 `git flow release finish 0.1.0`。按提示写合并说明与标签说明。版本参数不带 `v`，扩展按配置添加前缀。核对 `git show v0.1.0` 和两条长驻分支上的修复。
3. 已发布版本的紧急错误从 main 执行 `git flow hotfix start 0.1.1`。先补失败用例，修复后执行同样验收，再运行 `git flow hotfix finish 0.1.1` 并检查回合并。
4. 发布标签指向 main 的发布提交。发布操作与部署分开，远端、保护策略和发布权限由实际托管环境设置。

## 提交前

- 使用 `feat`、`fix`、`docs`、`test` 或 `chore` 等前缀，说明改动影响。分支名和 PR 保留计划编号。
- 运行 `make check`。涉及缓存、摄像头或支付时按[验收表](docs/quality.md)记录设备和未测范围。
- 检查 `git diff --cached` 和提交邮箱。真实照片、私有对局、权重、API 凭据、隧道配置和本地环境均不提交。安全问题见[报告说明](SECURITY.md#报告问题)。
- 安装 Gitleaks 8.28 后可运行 `gitleaks git --redact --pre-commit --staged .` 检查暂存区，运行 `gitleaks git --redact --log-opts="--all -m" .` 检查全部本地分支历史。
