# 复核结束后，如何交付一份能复查的底稿

一份“已处理 1 条”的截图不能回答是谁处理、依据是什么、来源是哪一版，也不能让接收人重算完成率。`review-export` 把一个读取事务里的冻结清单、来源指纹、全部事件和派生状态一起交付；接收人无需原数据库或模型标签就能重放。

## 浏览器演示与下载

在合成案例中展开 **Inspect recorded actions**，查看认领和结案记录。**Open this case in practice** 打开同一条合成记录的练习状态。练习操作保存在当前标签页。[打开公开示例](https://dev-belly.github.io/CreditVintage/review/#evidence)

**Download example ZIP** 下载已核验的合成底稿。通过 `review-web` 打开的本地工作台提供 **Download workspace ZIP**，下载当次读取事务中的完整复核队列和已保存操作。页面的 **Replay the downloaded evidence** 给出包含文件名和清单摘要的命令。

站点发布时会用文件名中的清单摘要核验固定的合成 ZIP，再重放案例并生成回执。后续构建沿用这组下载链接。2026 年 11 月 28 日发布的示例也按当时公开的摘要归档。[早期认领底稿](review/creditvintage-bee33a7b92a41e92e2467d5253fd1dc83d1b1c38b55c214ae441c933f69a302c.zip) · [早期结案底稿](review/creditvintage-688434131f859829838b507cfa50aadc541a9be89dc3c80e677e8e9593dfce1f.zip)

## 在浏览器核验收到的 ZIP

安装 CreditVintage 0.9.0 或更高版本后，运行 `creditvintage review-web`，打开终端显示的本机地址。选择 **Review evidence ZIP**。如果另行收到了清单摘要，可粘贴到 **Saved checkpoint**。点击 **Verify and open** 后，可以筛选案件，查看决定、备注和材料引用，也可以在 **Snapshot details** 查看队列来源和清单摘要。[安装说明](releases/v0.9.0.md)

**Saved checkpoint matched** 表示底稿重放成功，并与另外保存的摘要一致。**Internal replay verified** 表示文件通过了包内清单和事件重放检查。底稿由本地服务读取。已打开 SQLite 工作区时，可通过 **Open a delivered ZIP** 进入同一只读界面。

从 0.9.0 起，可以直接将 ZIP 路径传给 `creditvintage verify-reviews`。命令读取五个证据文件并重放，原 ZIP 保持只读。旧版 `v0.8.2` 可解压到单独目录后核验，适用其已发布的校验规则。

## 五分钟演示

先完成 [复核流程](REVIEW_WORKFLOW.md)中的认领和结案，然后在仓库根目录运行：

```powershell
$delivery = .\.venv\Scripts\creditvintage.exe review-export outputs/reviews.sqlite --out outputs/review-delivery | ConvertFrom-Json
$checkpoint = $delivery.bundle_sha256
.\.venv\Scripts\creditvintage.exe verify-reviews outputs/review-delivery --expected-sha256 $checkpoint
```

演示的结果为 48 条案例、2 条事件、47 条待处理和 1 条已结案，完成率为 1/48；`checkpoint_matched` 为 true。整个输出目录可复制到另一台安装了 CreditVintage 的机器，只需运行最后一条命令。Linux/macOS 使用已安装的 `creditvintage` 命令，保留同一参数。

目录包含 `source.json`、`review_queue.csv`、`events.json`、`status.json` 和 `manifest.json`。没有成熟预测、表现标签、模型训练数据或原分析目录；事件里的操作者、备注和材料引用仍需按实际数据权限处理。材料引用是文字，不包含附件原件。

导出不会覆盖已有目录。落盘失败会清理本次创建的文件，不留下一个可被当成完整交付的残包；进程被强制终止仍可能留有不完整目录，核验会拒绝缺失文件。重新导出时使用新的路径。

## 对账两次交付

接收人可以运行 `creditvintage review-web`，展开 **Choose deliveries**，分别选择早、晚两份 ZIP。可以为每份底稿提供独立保存的 SHA-256 摘要。对账会重放两份底稿，核对冻结队列和历史顺序，再显示新增操作及案件状态变化。两份底稿在本机读取，每份 ZIP 上限为 16 MiB，解包内容上限为 64 MiB。

在本地工作台展开 **Compare deliveries**，选择之前下载的 ZIP，再点 **Compare with workspace**。如果另行保存了那份底稿的摘要，可以一并填写。页面会从数据库读取一次当前快照，显示新增操作数、队列统计和受影响案例的前后版本、状态及决定。展开 **Inspect new actions** 可以按事件序号查看操作者、决定、备注和材料引用。工作台接受 16 MiB 以内的 ZIP，解包后的证据文件总计上限为 64 MiB。

**Snapshot checkpoints** 显示两份底稿的摘要，以及当前比较截止的事件序号。用 **Download compared workspace ZIP** 下载对账时使用的工作台快照。即使另一位复核人随后追加了操作，下载仍按原事件序号重放，核对摘要后才返回 ZIP。顶部 **Download workspace ZIP** 用来导出此刻的最新记录。

[公开合成案例](https://dev-belly.github.io/CreditVintage/review/#evidence)展示了从认领到结案的变化。**Download baseline ZIP** 是认领后的快照，**Download example ZIP** 是结案后的快照。两份底稿及其摘要可在本地独立核验。

已经拿到两份底稿时，可用 0.9.0 提供的 `compare-reviews` 对账。两个输入都支持导出目录或从工作台下载的 ZIP。

```powershell
$current = .\.venv\Scripts\creditvintage.exe review-export outputs/reviews.sqlite --out outputs/review-delivery-next | ConvertFrom-Json
.\.venv\Scripts\creditvintage.exe compare-reviews outputs/review-delivery outputs/review-delivery-next --baseline-sha256 $checkpoint --current-sha256 $current.bundle_sha256
```

命令分别重放两份底稿，检查冻结来源一致，并逐条核对旧事件是否完整保留在新日志开头。输出给出新增事件数、两次交付的队列统计，以及每个受影响案例的前后版本、状态和结案结果。若案例被认领后又释放，即使状态回到待处理，版本增加也会把它列入结果。

加上 `--include-actions` 时，`new_actions` 包含按序追加的完整操作记录，包括备注和材料引用。重新导出已交付的版本时，把回执中的 `events` 和 `bundle_sha256` 交给 `review-export`。

```powershell
.\.venv\Scripts\creditvintage.exe review-export outputs/reviews.sqlite --out outputs/review-delivery-recreated --through-event $current.events --expected-sha256 $current.bundle_sha256
```

`--through-event 0` 对应只有冻结队列的初始版本。通过序号和摘要校验后，命令才创建输出目录。

没有新事件时，`added_events` 为 0，`changed_cases` 为空。来源不同、历史被改写或参数顺序颠倒时，命令返回 2。两个摘要参数可独立传入，各自与另外保存的检查点匹配时，对应的 `checkpoint_matched` 为 true。

## 保存和复核对账回执

对账完成后，点击 **Download comparison receipt** 保存 JSON，也可用命令生成同一份回执。回执记录两份底稿的清单摘要、冻结来源、事件数、队列总数和案例状态变化。完整操作、操作者、备注和材料引用保存在原底稿中。

```powershell
.\.venv\Scripts\creditvintage.exe compare-reviews baseline.zip current.zip --receipt > comparison.json
.\.venv\Scripts\creditvintage.exe compare-reviews baseline.zip current.zip --check-receipt comparison.json
```

接收人保存回执和两份 ZIP。第二条命令重放两份底稿并核对回执，成功时返回 `receipt_verified` 为 true，内容不符时返回 2。若还需核对另行保存的可信摘要，在核验时加上 `--baseline-sha256` 和 `--current-sha256`。对账回执记录同一对快照在不同机器上可重算的结果。

## 为什么哈希和重放都要有

| 检查 | 回答的问题 | 不能证明什么 |
| --- | --- | --- |
| 文件摘要 | 文件是否匹配包内清单 | 清单本身是否来自原作者 |
| 冻结清单规则 | 逐笔数据是否合法，优先级是否符合分数与 ID 的约定 | 名单是否确实来自声称的原分析 |
| 状态重放 | 每次操作是否合法，所有者、版本链和当前统计是否一致 | 备注内容或材料是否真实 |
| 外部检查点 | 当前包是否匹配另行保存的 manifest 摘要 | 检查点的保管者身份或可信度 |

故意把 `status.json` 的完成率改成 100%，同步更新文件摘要仍会失败，因为事件重放得不到这个数字。故意把一个合法结案理由改成另一个合法理由，并同时更新摘要，内部重放可以通过：它没有能力知道原话是什么。原先另存的 `bundle_sha256` 此时会拒绝新的包。

因此 `$checkpoint` 只是在演示中保存在当前终端。实际交付时，接收人需要通过独立且可信的渠道保存或收到它，不能从待核验包里重新计算一个摘要后把它当作外部证明。没有传入 `--expected-sha256` 时，命令仍核验内部一致性，但明确返回 `checkpoint_matched: false`。这不是电子签名、不可篡改存证或身份认证。

## 2026-11-10 源码修复：先核对清单，再重放操作

此前的清单重放检查了摘要、表头、唯一 ID 和连续序号，但没有重新检查每笔贷款的字段和排序。
一个可复现的反例是：把 `raw_pd` 改成字符串 `nan`，同步更新队列摘要、包内摘要和派生状态；
旧核验仍返回 `verified`。这不是合法的概率，也不能因为所有哈希一致而被接受。

包含本次修复的源码让数据库状态查询、复核提交、底稿导出和独立底稿核验共用以下规则：

- 申请 ID 满足原申请表的安全 ASCII 与长度约定；决策日使用严格的 `YYYY-MM-DD`，放款月份与该日一致。
- 本金是正整数分，落在 SQLite int64 的逐笔范围内；客群属于原申请表的两类枚举。
- 原始 PD 与校准 PD 都是 `[0, 1]` 内的有限数，边界 `0`、`1` 仍合法。
- 队列按校准 PD 降序、申请 ID 升序排列，并保留已有的连续 `review_rank` 约束。

即使重新计算了所有摘要，非法字段、错序或错误的并列顺序也会被拒绝。
检查在追加操作事件和创建交付目录之前完成，失败不追加事件，也不产生一份新底稿。
核验保持只读；已有合法 v1 清单和交付包的字段原文、文件集合与摘要格式不变。

这层规则仍不能发现所有合法的整体改写。例如把原始 PD 换成另一个合法值，并同步重写所有内部证据，
依然需要原先独立保存的检查点来辨别。因此它补充的是数据与顺序约束，不是来源认证。

这套清单规则从 0.9.0 起随安装包发布。v0.8.2 使用当时的清单检查。[清单契约测试](../tests/test_review_queue_contract.py) · [0.9.0 安装说明](releases/v0.9.0.md)

## 导出时有人继续操作怎么办

导出在一个 SQLite 读取事务中捕获源清单和事件，然后只用这些字节生成文件。导出后有人重开案例不会改写已交付包；新包和旧包可以包含不同事件数与结论。接收人核验的是这次交付所记录的状态，不是数据库现在的最新状态。事件序号界定这份包覆盖到哪里。

数据库和交付包复用同一份状态约束，避免导出程序采用另一套松散规则。测试通过伪造统计、非法版本、非所有者结案、非 UTC 时间、额外标签字段、原数据库删除和导出后重开来检查边界。

实现：[review_bundle.py](../src/creditvintage/review_bundle.py)；反例：[test_review_bundle.py](../tests/test_review_bundle.py)。
