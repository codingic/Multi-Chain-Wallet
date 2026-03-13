# Multi-Chain Wallet MVP Spec

## 1. 文档目的

本文件定义当前仓库的第一版多链钱包实现规格，后续代码开发以本文件为准。

目标是把现有前端 UI 改造成一个基于 Internet Identity 登录的多链钱包：

- 用户使用 `II` 登录。
- 登录后，系统向 `chain-fusion-signer` 请求并展示当前用户的默认地址信息。
- MVP 必须支持以下链族身份：
  - `EVM` 地址
  - `Solana` 公钥 / 地址
  - `Bitcoin` 地址
  - `Internet Computer` principal / account 标识
- 用户可以像 `MetaMask` 一样新增账户地址。

说明：

- 用户原描述中的 `chain-fushion-signer` 这里统一写作 `chain-fusion-signer`。
- 如果实际部署名称或 canister 名称不同，代码里以真实名称为准。

## 2. 当前项目现状

仓库里已经有一套 React 前端界面，包含：

- 顶部栏、网络切换、登录按钮
- 地址展示
- 资产列表
- 余额查询
- 转账弹窗

但当前后端仍然是模板代码，尚未实现：

- `II` 登录接入
- 用户钱包档案存储
- 与 `chain-fusion-signer` 的地址派生/请求逻辑
- 真实的多链钱包接口

因此，本次开发不是从零写 UI，而是基于现有 UI 接入真实钱包数据流。

## 3. MVP 范围

### 3.1 必做

- 接入 `Internet Identity`
- 登录后识别当前用户 principal
- 前端支持代码级运行环境开关：
  - `local signer + local II`
  - `local signer + production II`
  - `production signer + production II`
- 为当前登录用户创建或读取钱包档案
- 为当前账户返回以下默认地址
  - `evm`
  - `solana`
  - `bitcoin`
  - `internet-computer`
- 支持新增账户
- 支持在前端切换账户并查看该账户在不同链上的地址
- 现有余额查询流程继续可用，查询地址改为“当前登录账户对应链地址”
- 当前版本 backend 不持久化地址
- 当前前端每次都直接向 `chain-fusion-signer` 请求地址
- 地址和签名仍由前端直连 signer，但支付模式改为 OISY 风格的 `PatronPaysIcrc2Cycles`
- backend 负责预先为当前登录用户初始化 signer allowance，并在本地开发时为自身 cycles ledger 账户补充 sponsor 余额
- 用户侧不需要手动执行 `cycles_ledger approve`

### 3.2 暂不做

- 助记词导入
- 私钥导入
- 自定义外部地址导入
- 多签
- 硬件钱包
- 地址删除
- 复杂权限系统
- 跨设备恢复流程设计

## 4. 产品定义

### 4.1 用户模型

一个 `II principal` 对应一个钱包档案 `WalletProfile`。

一个 `WalletProfile` 下可以有多个账户 `WalletAccount`。

每个 `WalletAccount` 都包含同一组派生索引下的四类链标识：

- 1 个 `EVM` 地址
- 1 个 `Solana` 公钥 / 地址
- 1 个 `Bitcoin` 地址
- 1 个 `ICP` principal / account 标识

也就是说，MVP 中“新增地址”实际定义为“新增一个账户组”，而不是只新增单链地址。

### 4.2 MetaMask 风格的新增账户

行为参考 `MetaMask` 的 “Add account”：

- 第一次登录时自动创建 `Account 1`
- 用户点击 “Add account” 后创建 `Account 2`
- 再次点击继续生成 `Account 3`、`Account 4`
- 新账户默认使用递增派生索引，不覆盖已有账户

MVP 约束：

- 新增的是“派生账户”，不是“导入账户”
- 账户默认名称为 `Account N`
- 后续可选支持重命名，但不作为本轮必做项

### 4.3 派生路径规则

MVP 明确使用 `caller principal + account index` 作为派生路径标识。

规则如下：

- 第一次请求地址时，派生路径使用 `<real_user_principal_id>0`
- 用户点击“Add account”新增第二个账户后，派生路径使用 `<real_user_principal_id>1`
- 用户继续新增第三个账户后，派生路径使用 `<real_user_principal_id>2`
- 以此类推

这里的 `principal` 只是示例占位，不是字面字符串。
实际实现中必须使用“当前登录用户的真实 principal id 文本”。

示例：

- 若用户 principal 为 `aaaaa-bbbbb-ccccc-ddddd-eeeee-fffff-ggggg-hhhhh-ii`
- 则：
  - `Account 1` 的派生路径标识为 `aaaaa-bbbbb-ccccc-ddddd-eeeee-fffff-ggggg-hhhhh-ii0`
  - `Account 2` 的派生路径标识为 `aaaaa-bbbbb-ccccc-ddddd-eeeee-fffff-ggggg-hhhhh-ii1`

触发时机：

- 用户首次登录并自动创建默认账户时，使用 `<real_user_principal_id>0`
- 用户点击“Add account”后创建第二个账户时，使用 `<real_user_principal_id>1`

MVP 约束：

- 当前版本同一个账户组下的 `EVM / SOL / BTC` 标识都基于同一个账户索引生成
- `ICP` 当前仍直接显示登录用户 principal，不通过 signer 派生子账户
- backend 必须保证同一 principal 和同一 index 生成结果稳定
- 不允许跳号或复用已存在 index

## 5. 网络范围

MVP 只正式支持以下四类网络入口：

- `evm`
- `solana`
- `bitcoin`
- `internet-computer`

说明：

- `evm` 表示一组复用同一地址的 EVM 网络族。
- MVP UI 中可以展示多个 EVM 网络名，例如 `Ethereum / Base / Arbitrum / Optimism / Polygon / BSC`，但地址来源是同一个 EVM signer 地址。
- `TRON / TON / NEAR / Aptos / Sui` 等链从 UI 和实现中移除，不再对用户暴露为“已支持”。

实现要求：

- 由 backend 的 `wallet_networks` 或等价接口只返回上述 MVP 网络
- 前端网络选择器只显示 backend 返回的网络

本版明确：

- `Base / Arbitrum / Optimism / Polygon / BSC / Avalanche / OKX` 等均归入 `evm` 地址族
- 是否展示哪些 EVM 网络名，取决于前端配置，但地址派生逻辑不变

## 6. 用户流程

### 6.1 首次进入

- 未登录时，页面可以展示 UI 框架
- 地址区、余额区展示未登录态提示
- 点击登录按钮，触发 `Internet Identity` 登录

### 6.2 登录成功

- 前端拿到登录身份
- 前端根据代码中的 runtime 开关，连接本地或生产 `II / signer`
- 前端先调用 backend 的 `allow_signing`
- 前端使用带身份的 signer actor 直接向 `chain-fusion-signer` 请求地址
- 前端使用带身份的 actor 调用 backend
- 前端内置默认 RPC；如果环境变量存在，则优先使用环境变量覆盖
- `Solana` 与 `Bitcoin` 余额必须由前端直接调用配置的 RPC / HTTP API 查询
- backend 当前不持久化 `WalletProfile`
- `WalletProfile / WalletAccount` 结构作为后续版本预留
- 前端为 `Account 1` 请求或读取：
  - `EVM` 地址
  - `SOL` 公钥 / 地址
  - `BTC` 地址
  - `ICP` principal / account 标识
- 前端默认选中 `Account 1`
- 前端根据当前选中的网络展示对应地址

### 6.3 切换网络

- 切换到 `evm` 或任一 EVM 网络时，展示当前账户的 `evm_address`
- 切换到 `solana` 时，展示当前账户的 `solana_address`
- 切换到 `bitcoin` 时，展示当前账户的 `bitcoin_address`
- 切换到 `internet-computer` 时，展示当前登录 principal
- 余额查询使用当前显示的地址
- `internet-computer` 不通过 signer 取地址，直接显示当前登录 principal
- `internet-computer` 余额由前端直接查询当前环境对应的 ICP ledger
- 本地开发模式下，前端查询本地 ICP ledger
- 如果本地 ICP ledger 未配置，前端明确提示先运行 `tool/deploy-local-icp-ledger.sh`
- `solana` 余额由前端调用 `RPC_SOLANA`
- `bitcoin` 余额由前端调用 `RPC_BITCOIN`
- 若内置默认 `blockstream` 在浏览器直连失败，前端可以只对默认值启用浏览器兼容回退，但用户显式配置的 `RPC_BITCOIN` 必须优先使用

### 6.4 新增账户

- 用户点击 “Add account”
- 当前版本账户索引由前端状态维护
- 前端按新账户索引调用 signer 生成该索引下的链地址 / 公钥
- 当前版本不把新账户结果写回 backend
- frontend 刷新账户列表
- frontend 自动切换到新建账户
- frontend 每次切换账户时，都重新按 `<principal><index>` 直接请求 signer
- `Account 1 => <principal>0`
- `Account 2 => <principal>1`
- `Account 3 => <principal>2`

## 7. 系统职责划分

### 7.1 前端职责

- 负责 `II` 登录 / 登出
- 维护登录态
- 创建带身份的 signer actor
- 创建带身份的 backend actor
- 在调用 signer 前先确保 backend sponsor allowance 已就绪
- 请求钱包档案
- 展示账户列表、当前账户、当前链地址
- 触发新增账户
- 用当前账户地址发起余额查询、转账
- 对 `solana / bitcoin` 的原生余额查询直接调用前端配置的 RPC / HTTP API
- 对 `internet-computer` 的原生余额查询直接调用当前环境的 ICP ledger canister
- 在地址不存在时直接向 signer 请求地址
- 当前版本不将 signer 返回的地址结果写回 backend
- 根据前端代码配置选择连接本地或生产 `II / signer`

### 7.2 Backend Canister 职责

- 识别调用者 principal
- 不代替前端向 signer 取地址或签名
- 负责为当前用户初始化 signer sponsor allowance
- 在本地开发模式下，负责把 backend canister cycles 补到 cycles ledger 账户，供 patron sponsor 使用
- 拒绝匿名用户的敏感操作
- 地址 / 公钥 / 派生路径持久化功能保留到后续版本
- 后续可在不改接口语义的前提下启用存储

### 7.3 chain-fusion-signer 职责

- 根据前端的请求，为当前登录用户返回目标链地址或公钥
- 支持至少：
  - EVM 地址
  - Solana 公钥 / 地址
  - Bitcoin 地址
  - ICP 不依赖 signer，直接使用当前 principal

注意：

- 前端直接调用 signer。
- backend 不负责代替用户调用 signer 生成地址，否则 caller principal 会变成 backend canister。
- signer 支付类型使用 `PatronPaysIcrc2Cycles`
- `patron` 固定为 backend canister principal
- backend 通过 `allow_signing` 预先在 cycles ledger 上为 signer 设置针对当前用户的 allowance
- signer 的实际 candid 方法名以真实服务定义为准，但前端可以封装 actor 进行直接调用。

## 8. 数据模型

以下数据结构为后续版本预留，当前版本未启用地址持久化。

### 8.1 WalletProfile

```rust
struct WalletProfile {
    owner: Principal,
    accounts: Vec<WalletAccount>,
    active_account_index: Option<u32>,
    created_at_ns: u64,
    updated_at_ns: u64,
}
```

### 8.2 WalletAccount

```rust
struct WalletAccount {
    id: String,                // 如 "account-1"
    index: u32,                // 派生索引，从 0 开始
    name: String,              // 如 "Account 1"
    derivation_path: String,   // 如 "<principal>0"
    evm_address: String,
    solana_address: String,
    solana_public_key: String, // 若 signer 只返回地址，可与 address 保持一致或留空
    bitcoin_address: String,
    icp_principal: String,
    created_at_ns: u64,
}
```

MVP 中 `active_account_index` 可以只作为前端默认展示参考，不要求强一致保存；如果实现简单，也可以不持久化当前选中账户，而是仅由前端状态维护。

## 9. Backend 对前端暴露的接口

MVP 推荐提供以下高层接口，而不是让前端继续按“每条链一个 request_address 方法”拼接。

### 9.1 认证与用户信息

- `whoami() -> principal`
- `service_info() -> ServiceInfo`

### 9.2 钱包接口

- `wallet_profile() -> WalletProfileView`
  - 返回当前 caller 的钱包档案
  - 若不存在则自动初始化
- `wallet_add_account() -> WalletAccountView`
  - 为当前 caller 新增一个账户
- `wallet_networks() -> vec<WalletNetworkInfo>`
  - MVP 返回 `evm/solana/bitcoin/internet-computer`

### 9.3 地址读取

- `wallet_address(network: String, account_id: opt String) -> WalletAddressResponse`
  - 当前版本前端直接请求 signer 地址
  - 不直接暴露 signer 细节

### 9.4 余额/转账

现有余额查询与转账接口可保留，但需要调整调用方式：

- 地址来源不再依赖 `xxx_request_address`
- 地址统一来自 `wallet_profile` 中当前账户的链地址

## 10. 前端与 signer / backend 的集成要求

前端与 backend / signer 集成时遵循以下原则：

- 地址派生以 “当前用户 principal + 账户索引” 为输入语义
- 派生路径字符串格式固定为 `"<principal><index>"`
- 第一组地址必须使用 `principal0`
- 实际 signer 所需参数格式，以 signer candid 为准
- 前端直接调用 signer 时，必须保持登录 principal 与地址派生 principal 一致
- 若 signer 接口区分链类型，前端在内部做映射
- 若 signer 返回的是公钥而不是最终地址，前端负责转换成前端需要展示的地址格式，或写回 backend 时一并保存
- 当前版本 backend 不保存地址；“写回 backend” 属于后续预留能力
- `chain-fusion-signer` 不需要额外前端 SDK 包；前端直接用 actor 调用即可
- 地址查询当前固定为前端直连 signer，每次重新请求
- 交易签名仍保持前端直连 signer，不走 backend 代理
- 当前 signer 支付模型固定为 `PatronPaysIcrc2Cycles`
- 用户不需要手动 `approve`
- backend 需要保证 signer sponsor allowance 在地址查询和签名前可用
- 本地开发环境允许使用较小的 sponsor cycles 阈值，避免 fresh local replica 因初始 cycles 偏小而无法完成 allow_signing
- 前端构建交易时使用各链自己的 SDK：
  - EVM 当前使用 `viem`
  - Solana / Bitcoin / ICP 在对应发送流程接入后分别使用各自链 SDK
- 默认 RPC 如下：
  - `ethereum`: `https://ethereum-rpc.publicnode.com`
  - `sepolia`: `https://ethereum-sepolia-rpc.publicnode.com`
  - `base`: `https://base-rpc.publicnode.com`
  - `bsc`: `https://bsc-rpc.publicnode.com`
  - `arbitrum`: `https://arbitrum-one-rpc.publicnode.com`
  - `optimism`: `https://optimism-rpc.publicnode.com`
  - `avalanche`: `https://avalanche-c-chain-rpc.publicnode.com`
  - `okx`: `https://xlayerrpc.okx.com`
  - `polygon`: `https://polygon-bor-rpc.publicnode.com`
  - `solana`: `https://api.mainnet-beta.solana.com`
  - `bitcoin`: `https://blockstream.info/api`

MVP 建议的内部逻辑：

1. 创建账户时，确定新的 `account_index`
2. 构造派生路径字符串 `format!("{principal}{account_index}")`
3. 前端调用 signer 获取：
   - EVM 地址
   - Solana 公钥/地址
   - Bitcoin 地址
4. 当前版本直接返回前端使用
5. 后续版本可选启用持久化到账户记录

如果 signer 的实际接口要求 `vec blob` 类型的 derivation path，前端负责把上述字符串规则映射到 signer 需要的参数格式；但业务语义必须保持为：

- `Account 1 => principal0`
- `Account 2 => principal1`
- `Account 3 => principal2`

错误处理要求：

- signer 请求失败时，账户创建应整体失败，避免只写入半成品账户
- 返回可读错误信息
- 匿名调用返回明确未登录错误
- 后续若启用 backend 持久化，持久化失败时必须返回明确错误

## 11. 前端改造要求

### 11.1 登录

当前 `TopBar` 里的登录按钮只是占位，需要改成真实 `II` 登录流程。

要求：

- 使用 `@dfinity/auth-client`
- 支持登录
- 支持登出
- 登录后页面状态自动刷新
- 在 UI 中展示当前 principal 的简略信息或登录状态

### 11.2 账户区

在当前顶部栏或地址信息区增加：

- 当前账户选择器
- “Add account” 按钮
- 当前账户名称

推荐交互：

- `Account 1`
- `Account 2`
- `Account 3`

用户选择账户后：

- 页面地址字段立即切换
- 后续余额查询基于该账户地址执行
- EVM 交易签名也必须使用当前选中账户的同一派生路径

### 11.3 地址展示

现有 `nativeAddressInput` 不再主要由用户手工输入。

改造后：

- 默认由登录后的当前账户地址自动填充
- 用户可以复制地址
- 资产列表必须始终显示，第一项固定为当前链主币 / 原生资产
- 后续如有 token，再从第二项开始追加显示
- 不要求手工编辑地址作为主流程

如果为了调试仍保留手工输入模式，应明确区分：

- `wallet mode`：使用登录账户地址
- `debug mode`：允许手工输入地址

MVP 默认走 `wallet mode`。

### 11.4 网络切换

网络切换必须与账户地址联动：

- `evm` 或任一 EVM 网络使用当前账户 `evm_address`
- `solana` 使用当前账户 `solana_address`
- `bitcoin` 使用当前账户 `bitcoin_address`
- `internet-computer` 使用当前登录 principal

### 11.5 未登录态

未登录时：

- 禁止新增账户
- 不调用受保护的钱包接口
- 地址区显示“请先登录”
- 余额区不自动请求

## 12. 状态与缓存

前端建议维护以下状态：

- `authState`
- `principal`
- `walletProfile`
- `selectedAccountId`
- `selectedNetwork`
- `derivedAddressForSelectedNetwork`

状态规则：

- 登录成功后一次性加载 `walletProfile`
- 新增账户成功后重新拉取 `walletProfile`
- 切换账户时无需重新请求 signer
- 切换网络时仅从本地 `walletProfile` 选择对应地址

## 13. 权限与安全

- 所有钱包相关 update/query 必须基于已登录身份
- backend 不信任前端传入的 owner principal
- owner 以 `caller()` 为准
- 匿名用户不能创建账户、不能读取私有钱包档案
- 日志中避免输出敏感上下文

说明：

- 地址本身可展示，但账户创建和档案读取属于用户态能力，必须校验身份

## 14. 与现有代码的落地原则

### 14.1 前端

现有前端文件中，以下位置需要作为主要改造入口：

- `frontend/src/App.jsx`
- `frontend/src/components/TopBar.jsx`
- `frontend/src/api/backend.js`

原则：

- 保留现有 UI 结构和样式基础
- 登录按钮从占位逻辑替换为真实登录逻辑
- 当前自动调用 `queryRequestAddress(actor, selectedNetwork)` 的流程，要改成从钱包档案读地址

### 14.2 后端

当前 `backend/lib.rs` 是 hello world 模板，需整体替换为钱包 canister 逻辑。

至少需要实现：

- 用户钱包档案存储
- 账户新增
- 钱包查询
- 与 signer 集成的地址派生
- 候选的余额/转账接口骨架

## 15. 验收标准

满足以下条件即视为 MVP 完成：

1. 用户可以通过 `II` 成功登录。
2. 登录后自动获得一个默认账户。
3. 默认账户可看到：
   - `EVM` 地址
   - `SOL` 地址 / 公钥
   - `BTC` 地址
   - `ICP` 标识
4. 用户可以点击 “Add account” 新增第二个账户。
5. 切换账户后，`EVM / SOL / BTC` 地址随之变化，`ICP` 继续显示当前登录 principal。
6. 切换网络后，地址展示正确映射到当前账户的对应链地址。
7. 未登录时不能新增账户，也不会误请求用户钱包数据。

## 16. 本轮实现约束

为了保证本轮开发可控，后续代码实现必须遵循以下约束：

- 先完成 `II + wallet profile + add account + address switch`
- 再适配现有余额查询
- 不在本轮引入“导入私钥/导入助记词”
- 不在本轮支持超出 `evm/solana/bitcoin/internet-computer` 之外的新链

## 17. 待确认项

以下问题当前按默认假设执行，若后续有新要求，再更新本文件：

### 17.1 新增账户的含义

默认假设：

- 新增的是一个多链账户组
- 每次新增同时生成 `EVM/SOL/BTC` 三类 signer 标识
- `ICP` 当前继续直接使用登录 principal
- 派生路径按 `principal + index` 递增，首个账户为 `principal0`

### 17.2 Solana 返回字段

默认假设：

- 前端主要展示可复制的 Solana 地址
- 如果 signer 还能返回原始公钥，则一并保存到 `solana_public_key`

### 17.3 现有多网络配置

默认假设：

- 当前多网络列表先收敛到 `EVM / Solana / Bitcoin / Internet Computer`
- 其他网络不在本轮上线范围

---

本文件创建后，后续代码实现应优先对齐本规格；如实现过程中需要偏离，必须先更新本文件再修改代码。
