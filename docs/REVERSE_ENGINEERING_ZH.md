# LAFALINK XD9500Q 私有 AC 协议逆向与 iStoreOS 实现详解

> 本文记录如何从一批失去原硬件 AC 的 LAFALINK 300 Mbps Ceiling Wireless AP(C) 出发，通过被动抓包、协议解码、单 MAC 最小实验和逐层验证，在 iStoreOS/OpenWrt 上实现一个可运行的私有 AC。
>
> 文中的地址和 MAC 仅用于解释协议。复现实验时必须替换成自己的接口、地址和白名单。不要把 SSH 密码、AP Web 密码、Cookie 或访问令牌写进源码、日志和抓包说明。

## 1. 项目背景与最终结果

已知条件很少：

- AP 铭牌给出了默认管理地址 `192.168.188.253`；
- 公开资料说明设备支持 FIT/FAT 模式，并有 “Get IP From AC”“AC Address”等配置；
- 原硬件 AC 已损坏，AP 本身仍能通电运行；
- AP 采用电网供电与 PoE 分离方案，不能把“断网”和“断电”混为一谈；
- 不能预设它使用 CAPWAP、SNMP、TR-069 或某个公开控制协议。

最后通过实机证据确认：

1. AP 未找到 AC 时，每约 3 秒发送一次广播；
2. 外层通信为 `0.0.0.0:9091 → 255.255.255.255:9090/UDP`；
3. UDP 载荷是标准 BOOTP/DHCP 报文，但被厂商放到了非标准端口；
4. 状态机为 `Discover → Offer → Request → ACK`；
5. AP 获得管理地址后，每约 5 秒向 AC 的 UDP 162 发送 SNMP v2 Trap 心跳；
6. AP Web 后端存在 XML CGI，可只读获取无线关联终端；
7. 客户端实时速率不能直接从 AP 标称速率推导，必须在 iStoreOS 网桥上计量实际字节增量；
8. 客户端名称与 IP 需要把 AP 关联表、DHCP 租约和邻居表按 MAC 融合；
9. 当前生产网络已经迁移到 `10.10.0.0/16`，AC 地址为 `10.10.0.1`。

## 2. 逆向原则

整个过程遵循四条原则。

### 2.1 证据先于实现

“设备像瘦 AP”不等于“使用 CAPWAP”。端口、厂商文档和界面字段都只能形成假设，只有抓包中的真实交互才能确认协议。

每一条结论都应标注证据等级：

| 等级 | 含义 | 示例 |
| --- | --- | --- |
| 已确认 | 抓包或实机响应可以重复验证 | UDP 9091→9090 每约 3 秒广播 |
| 高度可能 | 多项迹象一致，但缺少完整交互 | 某端口可能是注册通道 |
| 未知 | 证据不足 | 配置下发的完整字段语义 |

### 2.2 先被动，后主动

先抓包、解码、离线构包；只有当报文字段和回退办法足够明确时，才允许发送一个受控响应。

### 2.3 单 MAC、单次响应

第一次主动实验只针对一个精确 MAC：

- 默认 dry-run；
- 必须显式指定目标 MAC；
- 只响应一次并退出；
- 固定短租期；
- 保存请求、响应和结果抓包；
- 未命中白名单的设备永不响应。

### 2.4 随时可回退

控制器有两种模式：

- `passive`：监听并记录，不发送 Offer/ACK；
- `active`：只对 inventory 白名单设备发送响应。

切回 `passive` 不删除 AP 清单与历史分配关系。

## 3. 总体逆向流程

```mermaid
flowchart TD
    A["读取铭牌与公开资料"] --> B["建立协议假设清单"]
    B --> C["核对二层拓扑与供电方式"]
    C --> D["被动抓取 AP 完整启动流量"]
    D --> E["按 MAC、端口、周期和载荷分类"]
    E --> F{"发现标准 CAPWAP 证据？"}
    F -- "是" --> G["按 RFC 解码并验证状态机"]
    F -- "否" --> H["分析厂商私有端口与载荷"]
    H --> I["识别 BOOTP/DHCP Magic Cookie"]
    I --> J["离线构造候选 Offer"]
    J --> K["单 MAC、单次、短租期实验"]
    K --> L{"AP 是否发送 Request？"}
    L -- "否" --> M["保留证据并修正字段假设"]
    M --> J
    L -- "是" --> N["构造 ACK 并观察地址生效"]
    N --> O["观察上线后心跳与管理接口"]
    O --> P["扩展到持久白名单"]
    P --> Q["接入 LuCI、客户端与流量统计"]
```

## 4. 第一阶段：确认网络观察点

### 4.1 为什么必须先看拓扑

AP 的发现包是二层广播。若抓包点不在同一广播域，即使 AP 一直发包也看不到。电网供电与 PoE 数据分离时，还要确认 AP 的以太网数据最终进入 iStoreOS 的哪个桥接口。

建议先执行：

```sh
ip addr
ip route
ip neigh
bridge link
bridge vlan
ubus call network.interface dump
```

重点确认：

- LAN 桥是否为 `br-lan`；
- AP 数据口是否属于该桥；
- VLAN 是否把 AP 与抓包接口隔开；
- AP 默认地址是否被错误地经 WAN 路由；
- 断开 PoE 数据线是否真的让 AP 离线，还是仅断开数据。

如果访问 `192.168.188.253` 时路由显示走 WAN 网关，就不能据此判断 AP Web 不可用；这只说明默认地址不在当前 LAN 二层路径上。

### 4.2 从宽过滤开始

第一次抓包不要只过滤假定的 IP，因为 FIT AP 在获得地址前可能使用 `0.0.0.0`：

```sh
tcpdump -i br-lan -nn -e
```

确认 AP 的实际源 MAC 后再收窄：

```sh
tcpdump -i br-lan -nn -e -s0 \
  -w /tmp/lafalink-ap.pcap \
  ether host 18:40:A4:xx:xx:xx
```

正确的采集窗口应从 AP 通电前开始，并覆盖至少 180 秒，以包含：

- 启动 ARP/DHCP；
- AC 搜索；
- 固定周期重试；
- 可能的超时与备用发现路径。

## 5. 第二阶段：从流量特征识别私有发现协议

抓包得到的关键统计如下：

| 特征 | 观察结果 |
| --- | --- |
| 源 IP | `0.0.0.0` |
| 目的 IP | `255.255.255.255` |
| 源 UDP 端口 | `9091` |
| 目的 UDP 端口 | `9090` |
| 目标 MAC 的重试周期 | 约 3.003 秒 |
| 同类源 MAC | 12 个 |
| UDP 5246/5247 | 未观察到 |

这一步只能得出“存在厂商发现流量”，还不能直接知道载荷是什么。

### 5.1 解码载荷

将 UDP payload 导出或在 Wireshark 中按字节查看，会看到 BOOTP 固定头和 DHCP Magic Cookie：

```text
63 82 53 63
```

即 `0x63825363`。继续按 DHCP TLV 解码，可读到：

| 字段 | 含义 | 实机值示例 |
| --- | --- | --- |
| BOOTP `chaddr` | AP MAC | `18:40:A4:...` |
| Option 12 | Host Name/型号 | `XD9500Q` |
| Option 50 | 请求地址 | `192.168.188.253` |
| Option 53 | DHCP Message Type | `1`，即 Discover |
| Option 60 | Vendor Class | `udhcp 1.19.4` |

因此，协议并不是“完全未知的二进制格式”，而是：

```text
厂商 UDP 端口封装 + 标准 BOOTP/DHCP 载荷
```

这是逆向的关键转折点。之后无需猜测整个报文，只需确认厂商对标准字段的使用方式。

### 5.2 为什么不能把“未发现 CAPWAP”写成“不支持 CAPWAP”

本次启动窗口没有 5246/5247 流量，只能证明“当前模式、当前固件、当前网络条件下没有观察到 CAPWAP”。严谨结论应保留适用范围，避免过度外推。

## 6. 第三阶段：离线构造 AC 响应

Discover 已经提供构造 Offer 所需的大部分字段。响应必须保留：

- Transaction ID (`xid`)；
- Flags；
- Client Hardware Address (`chaddr`)；
- BOOTP 硬件类型和长度。

控制器填入：

- `yiaddr`：分配给该 AP 的管理 IP；
- `siaddr`：AC 地址；
- Option 53：Offer 为 `2`，ACK 为 `5`；
- Option 54：Server Identifier，即 AC 地址；
- Option 51：租期；
- Option 1/3/6：掩码、网关、DNS；
- Option 43：实验证实设备会使用的 AC 地址信息。

响应仍使用厂商端口：

```text
AC UDP 9090 → AP UDP 9091
```

由于 AP 尚未正常建立 IP 邻居关系，控制器先用白名单中的 `assigned_ip + MAC` 建立静态邻居项，再向分配地址发送二层可达的单播响应。

## 7. 单 MAC 主动实验

### 7.1 安全门槛

只有满足以下条件才进入主动实验：

- 已保存原始 pcap；
- Offer 可离线生成并逐字段检查；
- 测试 AP 可以明确识别；
- 只允许一个目标 MAC；
- 用户明确允许发送 Offer/ACK；
- 已准备停止程序、切回被动模式和清除邻居项的方法。

### 7.2 状态机验证

```mermaid
sequenceDiagram
    participant AP as "LAFALINK AP"
    participant AC as "iStoreOS 私有 AC"
    AP->>AC: "UDP 9091→9090 / DHCP Discover (53=1)"
    Note over AC: "校验格式、MAC 白名单与 assigned_ip"
    AC-->>AP: "UDP 9090→9091 / DHCP Offer (53=2)"
    AP->>AC: "UDP 9091→9090 / DHCP Request (53=3)"
    AC-->>AP: "UDP 9090→9091 / DHCP ACK (53=5)"
    AP->>AC: "UDP 162 / SNMP v2 Trap Heartbeat"
    AC-->>AC: "更新 last_seen、IP、协议状态和在线状态"
```

验证顺序不是“收到 Discover 就认为成功”，而是逐层观察：

1. Offer 是否发出；
2. AP 是否用同一事务逻辑返回 Request；
3. ACK 后 AP 是否停止高频 Discover；
4. 新管理 IP 是否能 ARP、Ping；
5. HTTP 管理接口是否可访问；
6. 是否出现新的周期心跳。

只有 1–6 均可重复，才能把协议从“候选假设”提升为“已确认”。

## 8. 第四阶段：识别上线心跳

ACK 后流量形态发生明显变化：AP 开始每约 5 秒向 AC UDP 162 发送 SNMP v2 Trap。

已确认的主要内容：

- Enterprise OID：`1.3.6.1.4.1.33980`；
- 设备标识：`YL-NETID-XD9500Q`；
- 事件文本：`Heartbeat`；
- AP MAC；
- 当前管理 IP。

控制器同时监听两个 socket：

```text
UDP 9090：Discover / Request
UDP 162 ：SNMP Trap 心跳
```

在线时间 `last_seen` 可以由发现、续租或心跳任一事件刷新。当前离线阈值为 15 秒，覆盖约三个心跳周期，在响应速度和偶发丢包之间取平衡。

```mermaid
stateDiagram-v2
    [*] --> Saved: "从 inventory 加载"
    Saved --> Discovering: "收到 Discover/Request"
    Discovering --> Managed: "白名单命中并完成 ACK"
    Managed --> Online: "收到 Heartbeat"
    Online --> Online: "心跳/续租刷新 last_seen"
    Online --> Offline: "now-last_seen > offline_timeout"
    Offline --> Online: "再次收到心跳或发现报文"
```

## 9. 第五阶段：发现 AP Web XML API

获得唯一管理地址后，对 AP Web 页面做只读分析。不要一开始就提交配置表单，而应先观察登录请求、Cookie 和 XHR/CGI 路径。

基础路径：

```text
http://<AP-IP>/cgi-bin/cgi.cgi?/app/route/
```

登录是 XML POST：

```xml
<LOGIN>
  <USER_NAME>...</USER_NAME>
  <PASSWD>...</PASSWD>
</LOGIN>
```

响应 `<MESSAGE>` 中的值作为后续 Cookie：

```text
Cookie: stork=<session>
```

已验证的只读接口包括：

| 路径 | 用途 |
| --- | --- |
| `system/basic` | 型号、固件、模式、运行时间、CPU、内存 |
| `wireless/config` | 信道、带宽、功率和射频参数 |
| `wireless/vap` | SSID、加密、隐藏、关联上限 |
| `wireless/associate` | 关联客户端 MAC、SSID、信号、速率、时长 |
| `wireless/stainfo` | 无线站点信息 |
| `network/lan` | LAN IP、MAC、AC Address、上联状态 |
| `network/wan` | WAN 地址、网关、DNS |
| `dhcp/config` | DHCP 池和租期 |
| `dhcp/clients` | DHCP 客户端 |

AP Web 凭据只保存在路由器：

```text
/etc/apmanager/credentials.json
```

文件权限应为 `0600`，不得进入状态 JSON、浏览器前端或公开日志。

## 10. 客户端数据为什么必须融合

AP 的 `wireless/associate` 能证明某个 MAC 连接在哪台 AP，并提供无线信号与关联时长，但部分固件的 `<IP>` 字段为空；设备名称通常也不在关联表中。

iStoreOS 掌握 DHCP 和邻居信息，因此使用 MAC 作为关联键：

```mermaid
flowchart LR
    A["AP wireless/associate"] -->|"MAC、SSID、信号、连接时长"| D["客户端记录融合"]
    B["/tmp/dhcp.leases"] -->|"MAC、IPv4、Hostname"| D
    C["ip neigh show"] -->|"MAC、IPv4/IPv6 回退"| D
    E["nft bridge counters"] -->|"MAC、上/下行字节"| D
    D --> F["/tmp/apmanager/clients.json"]
    D --> G["/tmp/apmanager/traffic.json"]
    F --> H["/tmp/apmanager/state.json"]
    G --> H
    H --> I["ubus/rpcd"]
    I --> J["LuCI 在线客户端表格"]
```

### 10.1 IP 回填优先级

客户端 IP 使用以下优先级：

1. AP `wireless/associate` 直接上报的 IP；
2. `/tmp/dhcp.leases` 中同 MAC 的 IPv4；
3. `ip neigh show` 中同 MAC 的 IPv4；
4. 邻居表中的 IPv6；
5. 均不存在时显示 `-`。

这个顺序既保留 AP 的原始证据，又解决了 AP 固件 `<IP>` 为空的问题。实机验证时，加入邻居表回退后，当前 27 条关联记录均获得了地址。

### 10.2 设备名称优先级

设备名称优先使用 DHCP 租约中的 hostname：

```text
MAC → DHCP lease hostname
IP  → DHCP lease hostname（回退）
无名称 → “未知设备”
```

随机 MAC 不妨碍匹配，因为关联表和 DHCP 租约在同一时刻看到的是同一个随机地址。但设备更换随机 MAC 后，历史名称不能跨 MAC 强行继承。

## 11. 实时流量速率的实现

AP 接口里的 `RX_RATE/TX_RATE` 通常是无线协商速率，不等于用户此刻实际传输了多少数据。要显示类似 `320 KB/s / 1.8 MB/s` 的实时吞吐量，需要在 iStoreOS 网桥上统计实际字节。

实现使用 nftables bridge family：

- 入方向按 `ether saddr <client-mac>` 统计上传；
- 出方向按 `ether daddr <client-mac>` 统计下载；
- 每 3 秒读取一次 counter；
- 用本次字节数减去上次字节数，再除以实际时间差。

公式：

```text
上传 B/s = max(0, current_up_bytes - previous_up_bytes) / elapsed_seconds
下载 B/s = max(0, current_down_bytes - previous_down_bytes) / elapsed_seconds
```

```mermaid
flowchart TD
    A["发现新客户端 MAC"] --> B["创建 nft ingress/egress counter"]
    B --> C["等待 3 秒采样周期"]
    C --> D["读取当前累计字节"]
    D --> E["与上一快照求差"]
    E --> F["除以实际 elapsed 秒数"]
    F --> G["生成 up_bps/down_bps"]
    G --> H["按 MAC 合并进 AP 客户端记录"]
    H --> C
```

前端按 IEC 量级格式化：

- `< 1024`：`B/s`；
- `≥ 1024`：`KB/s`；
- `≥ 1048576`：`MB/s`。

## 12. 生产控制器结构

```mermaid
flowchart TB
    subgraph APs["LAFALINK AP 集群"]
        A1["AP 10.10.0.20"]
        A2["AP 10.10.0.21"]
        AN["AP 10.10.0.x"]
    end

    subgraph Router["iStoreOS / 10.10.0.1"]
        D["apmanagerd-lua\nUDP 9090 + UDP 162"]
        P["apmanager-client-poll\n15 秒只读轮询"]
        T["apmanager-traffic\n3 秒流量采样"]
        S["state.json"]
        R["rpcd / ubus"]
        U["LuCI AP 管理"]
    end

    A1 -->|"Discover/Request/Trap"| D
    A2 -->|"Discover/Request/Trap"| D
    AN -->|"Discover/Request/Trap"| D
    D -->|"Offer/ACK，仅白名单"| APs
    P -->|"HTTP XML，只读"| APs
    P --> S
    T --> S
    D --> S
    S --> R --> U
```

主要文件职责：

| 文件 | 职责 |
| --- | --- |
| `/usr/sbin/apmanagerd-lua` | 发现解码、Offer/ACK、Trap 心跳、状态汇总 |
| `/etc/apmanager/inventory.json` | 持久 MAC 白名单与固定地址映射 |
| `/usr/sbin/apmanager-client-poll` | AP Web 登录、关联终端采集、名称/IP 回填 |
| `/usr/sbin/apmanager-traffic` | nftables 客户端实际流量计量 |
| `/tmp/apmanager/state.json` | 原子生成的统一运行状态 |
| `/usr/libexec/rpcd/apmanager` | 向 LuCI 暴露只读状态与模式切换 |
| `dashboard-v7.js` | KPI、逻辑拓扑、AP 和客户端可视化 |

## 13. 从单台实验扩展到多 AP

单台验证成功后，不能直接响应所有广播。扩展过程是：

1. 将已确认的 AP MAC 写入 inventory；
2. 为每个 MAC 分配唯一管理地址；
3. 收到报文时先严格解析 BOOTP/DHCP；
4. 用 MAC 查询 inventory；
5. 未知 MAC 只记录，不响应；
6. 已知 MAC 还要检查 `assigned_ip` 属于配置的管理地址前缀；
7. Discover 返回 Offer，Request 返回 ACK；
8. 每次状态写入使用临时文件加 `rename`，避免 LuCI 读到半截 JSON。

```mermaid
flowchart TD
    A["收到 UDP 9090 数据"] --> B{"BOOTP/DHCP 格式合法吗？"}
    B -- "否" --> X["丢弃"]
    B -- "是" --> C["提取 MAC、Option 50/53/60"]
    C --> D["更新发现状态"]
    D --> E{"mode=active？"}
    E -- "否" --> Y["只写状态"]
    E -- "是" --> F{"MAC 在 inventory 且有 assigned_ip？"}
    F -- "否" --> Y
    F -- "是" --> G{"地址前缀校验通过？"}
    G -- "否" --> Y
    G -- "是" --> H["建立 IP/MAC 邻居项"]
    H --> I{"Message Type"}
    I -- "Discover=1" --> J["发送 Offer=2"]
    I -- "Request=3" --> K["发送 ACK=5"]
```

## 14. 迁移到 10.10.0.0/16 的思路

原管理网络容量不足，因此将路由器 LAN 和 DHCP 池迁移到 `10.10.0.0/16`，AC 使用 `10.10.0.1`，AP 使用固定白名单地址。

迁移必须分层处理：

1. 先修改路由器 LAN 地址和 DHCP；
2. 保证操作终端能重新获取 10.10.x.x；
3. 更新 AC 的 `server_ip`；
4. 更新 inventory 中每台 AP 的 `assigned_ip`；
5. 逐台确认 Offer/ACK、Ping、HTTP 和 Trap；
6. 最后清理旧网段地址与临时兼容别名；
7. 扫描配置、租约和状态文件，确认不再依赖旧管理网段。

迁移期间最常见的问题是操作电脑自动切换 Wi-Fi，表现为突然获得其他网段地址、到 `10.10.0.1` 的路由进入 VPN/默认网关。每次部署前都应重新检查：

```sh
ipconfig getifaddr en0
route -n get 10.10.0.1
ping 10.10.0.1
```

## 15. 验证清单

### 15.1 协议层

- [ ] Discover 的源/目的端口和周期可重复；
- [ ] Magic Cookie 和 DHCP TLV 解码正确；
- [ ] Offer 保留 xid、flags 和 chaddr；
- [ ] Offer 后收到 Request；
- [ ] ACK 后 AP 使用分配地址；
- [ ] 未知 MAC 没有收到响应；
- [ ] UDP 162 心跳能刷新在线状态。

### 15.2 管理层

- [ ] 12 台 AP 地址不冲突；
- [ ] AP 重启后仍获得原地址；
- [ ] 被动/主动模式切换可回退；
- [ ] inventory 重启后仍保留；
- [ ] 状态 JSON 始终可解析；
- [ ] rpcd ACL 只开放所需方法。

### 15.3 客户端层

- [ ] 客户端 MAC 与所属 AP 正确；
- [ ] DHCP 租约能回填 hostname 和 IPv4；
- [ ] 无租约时邻居表能回填 IPv4/IPv6；
- [ ] 未知名称显示“未知设备”；
- [ ] 流量空闲时接近 0 B/s；
- [ ] 下载/上传测试时方向没有颠倒；
- [ ] 客户端离线后不会继续显示虚假增长。

### 15.4 前端层

- [ ] 页面使用新版本路径绕过 LuCI 缓存；
- [ ] AP 总数、在线、离线和用户数一致；
- [ ] 拓扑卡片显示每台 AP 的用户数及上下行；
- [ ] 客户端表格显示设备名称、IP、MAC、SSID、信号和实时速率；
- [ ] 手机和桌面宽度下均可阅读。

## 16. 失败路径与经验

### 16.1 一开始访问不到默认管理 IP

原因不一定是 AP 坏了。FIT AP 可能尚未拿到管理地址，或默认地址经错误路由走向 WAN。正确做法是先看二层广播，不以 Ping 结果代替协议判断。

### 16.2 只扫描常见端口

如果只看 67/68、5246/5247，会漏掉 9090/9091 封装。端口号只能帮助分类，payload 才决定协议本质。

### 16.3 AP 客户端 IP 为空

这是设备接口能力限制，不代表客户端没有 IP。解决办法是按 MAC 与 DHCP 租约、ARP/ND 邻居表融合，而不是在前端伪造地址。

### 16.4 把无线协商速率当实时速度

`RX_RATE/TX_RATE` 是链路速率，不能显示成实时 KB/s。实际吞吐必须通过字节计数器做时间差分。

### 16.5 LuCI 页面看起来没更新

LuCI 会缓存菜单索引和静态资源。部署新页面时使用递增路径（如 `dashboard-v7`），删除 `/tmp/luci-indexcache` 并重启 rpcd；浏览器端再执行强制刷新。

### 16.6 前端内联 SVG 不显示

不同 LuCI 主题和虚拟 DOM 版本对内联 SVG 的表现不一致。最终改用路由器自带 `/luci-static/resources/icons/*.svg`，由 `L.resource()` 构造地址，兼容性更好。

## 17. 尚未完成的边界

当前实现已经完成发现、地址接管、心跳、只读状态、客户端和实际流量展示，但以下内容仍应视为后续工作：

- 无线配置 POST 的字段级语义和回滚；
- SSID、密码、信道、功率的批量下发；
- AP 固件升级协议；
- AP 重启与恢复出厂的安全确认；
- 多品牌 Adapter；
- nft 规则的长期垃圾回收与大量客户端压力测试；
- DHCP hostname 的别名/人工备注机制；
- 完整 IPv6 客户端管理。

配置下发不应直接复制浏览器请求批量执行。正确路径是：先 GET 原配置，保存原始 XML，单字段修改，单 AP 验证，读取确认，失败自动回滚，最后才扩大范围。

## 18. 总结：可复用的逆向方法

这次工作的核心并不是“猜中 UDP 9090”，而是一套可复用的方法：

1. 从真实拓扑和广播域开始；
2. 用完整启动抓包建立可重复证据；
3. 把端口、周期、方向和载荷分层分析；
4. 尽量识别私有封装中的标准协议结构；
5. 离线构包后才做单设备主动实验；
6. 用状态变化而不是单个响应判断成功；
7. 白名单、被动模式和持久 inventory 保证可控；
8. 将 AP、DHCP、邻居表和网桥计数器的数据按 MAC 融合；
9. 后端统一状态，再由 rpcd/LuCI 展示；
10. 每次扩展都保留回退路径和现场证据。

最终形成的不是一个写死页面，而是清晰分层的系统：底层 LAFALINK Adapter 负责私有协议，中间层负责状态与数据融合，上层 LuCI 负责可视化。这也是以后增加其他 AP 品牌时可以继续复用的架构。
