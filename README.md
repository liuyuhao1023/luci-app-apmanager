# AP Manager for iStoreOS/OpenWrt

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

第一版方案 B 实现：`apmanagerd` + LAFALINK Adapter + LuCI 页面。当前 iStoreOS 默认使用自带 Lua/nixio 运行时；同时保留已测试的 C 核心，供 SDK 构建原生版本。

## 当前能力

- 支持被动监听和白名单主动接管两种模式
- 主动模式按持久清单为 AP 发送 Offer/ACK，未知 MAC 永不响应
- 监听 UDP 162 SNMP Trap，并用厂商 OID 心跳刷新在线状态
- 每 15 秒只读采集各 AP 的关联终端数量、MAC、信号、速率和连接时长
- 解析 LAFALINK/XD9500Q 的 DHCP-over-UDP 发现报文
- 记录 MAC、型号/主机名、请求 IP、客户端标识、首次/最后发现时间和发现次数
- 根据最后发现时间计算在线/离线状态
- 原子生成 `/tmp/apmanager/state.json`
- 通过 rpcd/ubus 暴露 `apmanager.status`
- 在 LuCI 的“网络 → AP 管理”显示控制器和 AP 列表
- 在 LuCI 中显示原始请求 IP、分配 IP，并可安全切换主动/被动模式
- 提供 KPI 卡片、逻辑网络拓扑、AP 用户数和在线客户端明细
- 支持单台 AP 的 2.4 GHz 主 SSID、密码、信道、带宽、功率、隐藏状态与客户端上限配置
- 配置修改前保存完整 XML，写入后回读校验；不一致时自动尝试回滚
- 动态识别无线客户端并限制每台终端下载 50 Mbps、上传 15 Mbps（可通过 UCI 调整）
- 前端支持随时调整每客户端上传、下载上限，保存后立即生效
- 阻止无线客户端访问 WAN 上级及其他 RFC1918 私网，同时保留互联网和 `10.10.0.1` 访问
- 支持 AP 侧客户端隔离与每 AP 最大关联数，用作软负载均衡门槛
- 为后续无线配置下发预留 Adapter 边界

主动模式仅响应持久 inventory 中已配置 `assigned_ip` 的白名单 MAC；未知 MAC 永不响应。

## 源码布局

完整逆向过程、协议状态机、数据融合与验证方法见 [LAFALINK XD9500Q 私有 AC 协议逆向与 iStoreOS 实现详解](docs/REVERSE_ENGINEERING_ZH.md)。

```text
src/apmanagerd.c                         后台守护进程
openwrt/Makefile                         OpenWrt SDK 软件包定义
files/etc/config/apmanager               UCI 默认配置
files/etc/init.d/apmanager               procd 服务
files/usr/libexec/rpcd/apmanager         ubus/rpcd 后端
files/usr/share/luci/menu.d/...          LuCI 菜单
files/usr/share/rpcd/acl.d/...           LuCI ACL
htdocs/.../overview.js                   LuCI 页面
tests/                                   协议与集成测试
```

## 本地测试

```sh
make test
```

## 使用 OpenWrt SDK 构建

将本目录放入 SDK：

```sh
cp -r luci-app-apmanager <sdk>/package/
cd <sdk>
make menuconfig
# LuCI -> Applications -> luci-app-apmanager
make package/luci-app-apmanager/compile V=s
```

生成的 `.ipk` 安装后：

```sh
opkg install luci-app-apmanager_*.ipk
/etc/init.d/apmanager enable
/etc/init.d/apmanager start
ubus call apmanager status
```

默认配置：

```uci
config apmanager 'main'
        option enabled '1'
        option mode 'passive'
        option interface 'br-lan'
        option port '9090'
        option offline_timeout '15'
```

## 安全约束

- 默认建议先以 `passive` 观察；`active` 仅对 inventory 白名单及合法管理网段地址响应。
- rpcd 只允许切换 `passive` / `active`，不接受任意命令或地址。
- 状态 JSON 不包含无线密码、SSH 密码或 Cookie。
- AP Web 凭据仅保存在路由器 `/etc/apmanager/credentials.json`（`0600`），不进入源码包或状态 JSON。
