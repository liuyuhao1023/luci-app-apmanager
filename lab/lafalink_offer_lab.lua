#!/usr/bin/lua
-- One-shot, exact-MAC LAFALINK Offer hypothesis. Isolated/logically isolated lab only.
local nixio = require "nixio"
local jsonc = require "luci.jsonc"
local DHCP_MAGIC = string.char(0x63, 0x82, 0x53, 0x63)

local target = assert(arg[1], "target MAC required"):upper()
local offer_ip = arg[2] or "192.168.100.253"
local ac_ip = arg[3] or "192.168.100.1"
local evidence_path = arg[4] or "/tmp/apmanager-lab-evidence.json"

local function mac_text(s, p)
	local b = {s:byte(p, p + 5)}
	return #b == 6 and string.format("%02X:%02X:%02X:%02X:%02X:%02X", unpack(b)) or nil
end
local function ip_bytes(ip)
	local out = {}
	for part in ip:gmatch("%d+") do out[#out + 1] = string.char(tonumber(part)) end
	assert(#out == 4, "invalid IP")
	return table.concat(out)
end
local function u16(s, p)
	local a, b = s:byte(p, p + 1); return a * 256 + b
end
local function option(code, value) return string.char(code, #value) .. value end

local function is_discover(data)
	if #data < 240 or data:sub(1, 3) ~= "\1\1\6" or data:sub(237, 240) ~= DHCP_MAGIC then return false end
	local pos = 241
	while pos <= #data do
		local code = data:byte(pos); pos = pos + 1
		if code == 255 then break end
		if code ~= 0 then
			local len = data:byte(pos); if not len or pos + len > #data then return false end
			pos = pos + 1
			if code == 53 and len == 1 then return data:byte(pos) == 1 end
			pos = pos + len
		end
	end
	return false
end

local function build_offer(req)
	local fixed = {}
	for i = 1, 236 do fixed[i] = "\0" end
	fixed[1], fixed[2], fixed[3] = "\2", "\1", "\6"
	for i = 5, 8 do fixed[i] = req:sub(i, i) end
	for i = 11, 12 do fixed[i] = req:sub(i, i) end
	local yiaddr, server = ip_bytes(offer_ip), ip_bytes(ac_ip)
	for i = 1, 4 do fixed[16 + i] = yiaddr:sub(i, i); fixed[20 + i] = server:sub(i, i) end
	for i = 29, 34 do fixed[i] = req:sub(i, i) end
	local options = DHCP_MAGIC
		.. option(53, "\2") .. option(54, server)
		.. option(51, "\0\0\0\60") .. option(1, ip_bytes("255.255.255.0"))
		.. option(3, server) .. option(6, server) .. option(43, server) .. "\255"
	return table.concat(fixed) .. options
end

local sock = assert(nixio.socket("inet", "dgram"))
assert(sock:setopt("socket", "reuseaddr", 1))
assert(sock:setopt("socket", "broadcast", 1))
assert(sock:setopt("socket", "bindtodevice", "br-lan"))
assert(sock:setopt("socket", "rcvtimeo", 20))
assert(sock:bind("0.0.0.0", 9090))

local result = {target_mac = target, offer_ip = offer_ip, ac_ip = ac_ip, sent = false, started_at = os.time()}
while true do
	local data = sock:recv(2048)
	if not data then result.error = "timeout"; break end
	local mac = mac_text(data, 29)
	if mac == target and is_discover(data) then
		local offer = build_offer(data)
		local sent = sock:sendto(offer, offer_ip, 9091)
		result.sent = sent == #offer
		result.bytes = sent
		result.xid = string.format("%02X%02X%02X%02X", data:byte(5, 8))
		result.flags = string.format("%04X", u16(data, 11))
		result.sent_at = os.time()
		break
	end
end
local fp = assert(io.open(evidence_path, "w")); fp:write(jsonc.stringify(result), "\n"); fp:close()
print(jsonc.stringify(result))
os.exit(result.sent and 0 or 1)
