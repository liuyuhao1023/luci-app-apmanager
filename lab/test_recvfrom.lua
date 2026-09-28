#!/usr/bin/lua
local nixio = require "nixio"
local s = assert(nixio.socket("inet", "dgram"))
assert(s:setopt("socket", "reuseaddr", 1))
assert(s:setopt("socket", "bindtodevice", "br-lan"))
assert(s:bind("0.0.0.0", 162))
local data, host, port = s:recvfrom(2048)
print(type(data), data and #data, tostring(host), tostring(port))
