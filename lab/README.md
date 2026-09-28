# 单 AP 主动响应实验

此目录不是生产服务。它实现一个待验证的 AC Offer 假设：收到目标 MAC 的 UDP 9090 DHCP Discover 后，构造标准 DHCP Offer，并从 UDP 9090 发往 9091。

安全措施：

- 必须提供精确 `--target-mac`
- 默认 dry-run，不发送数据
- `--send` 广播时必须指定接口
- 命中一次后立即退出
- Offer 租期固定为 300 秒
- 每次实验写出 JSON 证据

这只是依据抓包结构构造的协议假设，不代表已确认的 LAFALINK AC 响应格式。必须在只连接一台 AP 的隔离网络中运行。

示例（只监听，不发送）：

```sh
python3 lafalink_offer_lab.py \
  --target-mac 18:40:A4:AE:F8:F7 \
  --listen-port 19090 \
  --timeout 30
```

隔离实验命令必须在确认物理隔离后另行生成。

