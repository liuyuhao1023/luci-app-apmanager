#!/usr/bin/env python3
"""Guarded LAFALINK UDP 9090 DHCP-Offer experiment.

The observed AP request is a DHCP Discover carried directly in UDP 9091->9090.
This tool builds a standards-shaped DHCP Offer hypothesis and can either inspect it
offline or send exactly one response to one allow-listed MAC in an isolated lab.
"""

from __future__ import annotations

import argparse
import dataclasses
import ipaddress
import json
import socket
import struct
import time
from pathlib import Path

MAGIC = b"\x63\x82\x53\x63"


@dataclasses.dataclass
class Discovery:
    xid: int
    flags: int
    mac: bytes
    requested_ip: str
    hostname: str
    vendor: str
    dhcp_type: int

    @property
    def mac_text(self) -> str:
        return ":".join(f"{b:02X}" for b in self.mac)


def clean_ascii(value: bytes) -> str:
    return "".join(chr(b) if 32 <= b <= 126 else "?" for b in value)


def parse_discovery(packet: bytes) -> Discovery | None:
    if len(packet) < 240 or packet[0:3] != b"\x01\x01\x06" or packet[236:240] != MAGIC:
        return None
    options: dict[int, bytes] = {}
    pos = 240
    while pos < len(packet):
        code = packet[pos]
        pos += 1
        if code == 255:
            break
        if code == 0:
            continue
        if pos >= len(packet):
            return None
        length = packet[pos]
        pos += 1
        if pos + length > len(packet):
            return None
        options[code] = packet[pos : pos + length]
        pos += length
    if options.get(53) not in (b"\x01", b"\x03"):
        return None
    requested = str(ipaddress.ip_address(options[50])) if len(options.get(50, b"")) == 4 else ""
    return Discovery(
        xid=struct.unpack("!I", packet[4:8])[0],
        flags=struct.unpack("!H", packet[10:12])[0],
        mac=packet[28:34],
        requested_ip=requested,
        hostname=clean_ascii(options.get(12, b"")),
        vendor=clean_ascii(options.get(60, b"")),
        dhcp_type=options[53][0],
    )


def option(code: int, value: bytes) -> bytes:
    if len(value) > 255:
        raise ValueError("DHCP option too long")
    return bytes((code, len(value))) + value


def build_offer(request: Discovery, offer_ip: str, ac_ip: str, netmask: str, gateway: str, message_type: int = 2) -> bytes:
    offered = ipaddress.ip_address(offer_ip).packed
    server = ipaddress.ip_address(ac_ip).packed
    mask = ipaddress.ip_address(netmask).packed
    router = ipaddress.ip_address(gateway).packed
    fixed = bytearray(236)
    fixed[0:4] = b"\x02\x01\x06\x00"
    fixed[4:8] = struct.pack("!I", request.xid)
    fixed[10:12] = struct.pack("!H", request.flags)
    fixed[16:20] = offered
    fixed[20:24] = server
    fixed[28:34] = request.mac
    options = b"".join(
        (
            option(53, bytes((message_type,))),
            option(54, server),
            option(51, struct.pack("!I", 300)),
            option(1, mask),
            option(3, router),
            option(6, server),
            option(43, server),
            b"\xff",
        )
    )
    return bytes(fixed) + MAGIC + options


def discovery_dict(req: Discovery) -> dict[str, object]:
    return {
        "xid": f"0x{req.xid:08x}",
        "flags": f"0x{req.flags:04x}",
        "mac": req.mac_text,
        "requested_ip": req.requested_ip,
        "hostname": req.hostname,
        "vendor": req.vendor,
        "dhcp_type": req.dhcp_type,
    }


def serve(args: argparse.Namespace) -> int:
    target = args.target_mac.upper()
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
    if args.interface and hasattr(socket, "SO_BINDTODEVICE"):
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, args.interface.encode() + b"\0")
    sock.bind(("0.0.0.0", args.listen_port))
    sock.settimeout(args.timeout)
    print(f"lab listener UDP {args.listen_port}; allow-list {target}; timeout {args.timeout}s")
    deadline = time.monotonic() + args.timeout
    while time.monotonic() < deadline:
        try:
            packet, peer = sock.recvfrom(2048)
        except TimeoutError:
            break
        request = parse_discovery(packet)
        if not request or request.mac_text != target:
            continue
        offer = build_offer(request, args.offer_ip, args.ac_ip, args.netmask, args.gateway)
        evidence = {"request": discovery_dict(request), "peer": peer, "offer_length": len(offer), "sent": False}
        if args.send:
            sock.sendto(offer, (args.destination, args.response_port))
            evidence["sent"] = True
        Path(args.evidence).write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(evidence, ensure_ascii=False))
        return 0
    print("no matching discovery received")
    return 3


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target-mac", required=True)
    parser.add_argument("--interface", default="")
    parser.add_argument("--listen-port", type=int, default=9090)
    parser.add_argument("--response-port", type=int, default=9091)
    parser.add_argument("--destination", default="255.255.255.255")
    parser.add_argument("--offer-ip", default="192.168.100.253")
    parser.add_argument("--ac-ip", default="192.168.100.1")
    parser.add_argument("--netmask", default="255.255.255.0")
    parser.add_argument("--gateway", default="192.168.100.1")
    parser.add_argument("--timeout", type=int, default=60)
    parser.add_argument("--evidence", default="lafalink-lab-evidence.json")
    parser.add_argument("--send", action="store_true", help="send one experimental response; omit for dry-run")
    args = parser.parse_args()
    if args.send and args.destination == "255.255.255.255" and not args.interface:
        parser.error("--send to broadcast requires --interface")
    return serve(args)


if __name__ == "__main__":
    raise SystemExit(main())
