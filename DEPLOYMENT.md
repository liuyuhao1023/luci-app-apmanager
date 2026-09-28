# 当前部署状态

部署目标：`192.168.100.1`（iStoreOS 24.10.7 x86_64）

## 已安装

- `/usr/sbin/apmanagerd-lua`
- `/etc/init.d/apmanager`
- `/etc/config/apmanager`
- `/usr/libexec/rpcd/apmanager`
- `/usr/share/luci/menu.d/luci-app-apmanager.json`
- `/usr/share/rpcd/acl.d/luci-app-apmanager.json`
- `/www/luci-static/resources/view/apmanager/overview.js`

服务已启用开机启动，当前运行模式为 `active`，但只响应 inventory 白名单 MAC。

LuCI 地址：`http://192.168.100.1/cgi-bin/luci/admin/network/apmanager`

命令行检查：

```sh
/etc/init.d/apmanager running
ubus call apmanager status
logread -e apmanager
```

## 实机验证结果

- UDP 9090 监听成功
- 实时识别 12 个 `18:40:A4:*` 接口
- 当前模型均为 `XD9500Q`
- 12 个接口均已完成 Offer/Request/ACK 并取得唯一管理地址
- 12 个接口均能通过 ICMP 和 HTTP 访问
- UDP 162 SNMP Trap 心跳已接入在线状态
- 当前请求地址均为 `192.168.188.253`
- 状态 JSON 与 ubus 输出正常
- rpcd/LuCI ACL 与菜单 JSON 通过解析检查
- 主动模式已经通过单 MAC Offer/ACK 和 12 MAC 白名单实机验证

## 运维与回退

在 LuCI 页面可切换“主动接管 / 被动监听”。命令行回退：

```sh
uci set apmanager.main.mode=passive
uci commit apmanager
/etc/init.d/apmanager restart
```

切换模式不会删除 `/etc/apmanager/inventory.json`，其中的 AP MAC、原始请求地址和分配地址会继续保留。
