#!/usr/bin/env python3
"""Extract the newest matching Discover from Ethernet PCAP and build one Offer payload."""
from __future__ import annotations

import argparse
import ipaddress
import pathlib
import struct
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lafalink_offer_lab import build_offer, discovery_dict, parse_discovery


def packets(path: pathlib.Path):
    with path.open("rb") as fp:
        magic = fp.read(4)
        if magic == b"\xd4\xc3\xb2\xa1": endian = "<"
        elif magic == b"\xa1\xb2\xc3\xd4": endian = ">"
        else: raise ValueError("unsupported PCAP format")
        header = fp.read(20)
        if len(header) != 20: raise ValueError("truncated PCAP header")
        while True:
            record = fp.read(16)
            if not record: break
            if len(record) != 16: raise ValueError("truncated PCAP record")
            _, _, captured, _ = struct.unpack(endian + "IIII", record)
            frame = fp.read(captured)
            if len(frame) != captured: raise ValueError("truncated PCAP packet")
            yield frame


def udp_payload(frame: bytes) -> bytes | None:
    if len(frame) < 42 or frame[12:14] != b"\x08\x00": return None
    ihl = (frame[14] & 15) * 4
    if ihl < 20 or len(frame) < 14 + ihl + 8 or frame[23] != 17: return None
    udp = 14 + ihl
    if struct.unpack("!HH", frame[udp:udp + 4]) != (9091, 9090): return None
    length = struct.unpack("!H", frame[udp + 4:udp + 6])[0]
    return frame[udp + 8:udp + length]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pcap", type=pathlib.Path, required=True)
    ap.add_argument("--target-mac", required=True)
    ap.add_argument("--offer-ip", default="192.168.100.253")
    ap.add_argument("--ac-ip", default="192.168.100.1")
    ap.add_argument("--output", type=pathlib.Path, required=True)
    ap.add_argument("--message-type", choices=("offer", "ack"), default="offer")
    args = ap.parse_args()
    target = args.target_mac.upper()
    match = None
    for frame in packets(args.pcap):
        payload = udp_payload(frame)
        request = parse_discovery(payload) if payload else None
        if request and request.mac_text == target:
            match = request
    if not match:
        raise SystemExit("matching discovery not found")
    message_type = 2 if args.message_type == "offer" else 5
    offer = build_offer(match, args.offer_ip, args.ac_ip, "255.255.255.0", args.ac_ip, message_type)
    args.output.write_bytes(offer)
    print(discovery_dict(match))
    print(f"wrote {len(offer)} bytes to {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
