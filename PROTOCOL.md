# LAFALINK XD9500Q 协议结果

## AC 发现及地址分配

AP 使用标准 BOOTP/DHCP 载荷，但传输端口被厂商重新封装：

```text
AP → AC: 0.0.0.0:9091 → 255.255.255.255:9090
AC → AP: 192.168.100.1:9090 → assigned_ip:9091（二层单播）
```

状态机已经实机确认：

```text
Discover(53=1) → Offer(53=2) → Request(53=3) → ACK(53=5)
```

DHCP Option 43 与 Server ID 均为 AC 地址 `192.168.100.1`。当前租期为 300 秒，守护进程会对 inventory 白名单设备的续租 Request 自动 ACK。

## 上线心跳

ACK 后 AP 使用固定地址，并每 5 秒向 AC 的 UDP 162 发送 SNMP v2 Trap。

已确认内容：

- Enterprise OID：`1.3.6.1.4.1.33980`
- 设备标识：`YL-NETID-XD9500Q`
- 事件：`Heartbeat`
- AP MAC
- 当前管理 IP

守护进程同时监听 UDP 9090 与 UDP 162；在线状态以发现/续租或 SNMP 心跳任一最新时间刷新。

## Web 管理接口

基础 URL：`http://<AP-IP>/cgi-bin/cgi.cgi?/app/route/`

登录：

```text
POST login
XML: <LOGIN><USER_NAME>...</USER_NAME><PASSWD>...</PASSWD></LOGIN>
返回 MESSAGE 会话值，后续 Cookie: stork=<session>
```

已用 GET 确认的只读接口：

| 接口 | 信息 |
| --- | --- |
| `system/basic` | 型号、固件、模式、运行时间、CPU、内存 |
| `wireless/config` | 信道、带宽、功率、国家、MAC、射频参数 |
| `wireless/vap` | SSID、加密、隐藏、关联上限、VAP |
| `wireless/associate` | 客户端 MAC/IP、SSID、信号、噪声、速率、关联时间 |
| `wireless/stainfo` | 无线站点信息 |
| `network/lan` | LAN IP、MAC、AC Address、上联状态 |
| `network/wan` | WAN 地址、网关、DNS |
| `dhcp/config` | 地址池与租期 |
| `dhcp/clients` | DHCP 客户端 |

配置接口使用 POST XML。尚未在生产 AP 上执行配置 POST；后续 Adapter 必须先读取原 XML、做字段级差分，并提供单台回滚。

