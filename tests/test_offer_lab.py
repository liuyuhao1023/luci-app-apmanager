#!/usr/bin/env python3
import importlib.util
import pathlib
import socket
import struct
import sys

BASE = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("lab", BASE / "lab/lafalink_offer_lab.py")
lab = importlib.util.module_from_spec(spec)
assert spec.loader
sys.modules[spec.name] = lab
spec.loader.exec_module(lab)

fixed = bytearray(236)
fixed[0:4] = b"\x01\x01\x06\x00"
fixed[4:8] = struct.pack("!I", 0x12345678)
fixed[10:12] = b"\x80\x00"
fixed[28:34] = bytes.fromhex("1840a4aef8f7")
packet = bytes(fixed) + lab.MAGIC + b"\x35\x01\x01\x32\x04" + socket.inet_aton("192.168.188.253") + b"\x0c\x07XD9500Q\x3c\x0cudhcp 1.19.4\xff"
request = lab.parse_discovery(packet)
assert request
assert request.mac_text == "18:40:A4:AE:F8:F7"
assert request.requested_ip == "192.168.188.253"
assert request.hostname == "XD9500Q"
assert request.dhcp_type == 1
offer = lab.build_offer(request, "192.168.100.253", "192.168.100.1", "255.255.255.0", "192.168.100.1")
assert offer[0] == 2
assert offer[4:8] == fixed[4:8]
assert offer[16:20] == socket.inet_aton("192.168.100.253")
assert offer[20:24] == socket.inet_aton("192.168.100.1")
assert offer[28:34] == fixed[28:34]
assert offer[236:240] == lab.MAGIC
print("LAFALINK offer laboratory tests passed.")
