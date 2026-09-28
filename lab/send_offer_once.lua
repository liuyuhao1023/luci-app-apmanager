#!/usr/bin/lua
-- Sends one prebuilt payload. Caller must install an exact-MAC neighbor entry first.
local nixio = require "nixio"
local path = assert(arg[1], "payload path required")
local destination = assert(arg[2], "unicast destination required")
local fp = assert(io.open(path, "rb"))
local payload = fp:read("*a"); fp:close()
assert(#payload >= 240 and payload:sub(1, 3) == "\2\1\6", "invalid Offer payload")
local sock = assert(nixio.socket("inet", "dgram"))
assert(sock:setopt("socket", "reuseaddr", 1))
assert(sock:setopt("socket", "bindtodevice", "br-lan"))
assert(sock:bind("0.0.0.0", 9090))
local sent = assert(sock:sendto(payload, destination, 9091))
assert(sent == #payload, "short send")
print(string.format("sent %d bytes to %s:9091", sent, destination))
