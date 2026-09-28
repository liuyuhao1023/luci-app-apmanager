#!/usr/bin/env python3
import argparse
import socket
import struct


def packet(mac: bytes, hostname: str, requested_ip: str) -> bytes:
    fixed = bytearray(236)
    fixed[0:4] = bytes((1, 1, 6, 0))
    fixed[4:8] = struct.pack("!I", 0x12345678)
    fixed[10:12] = struct.pack("!H", 0x8000)
    fixed[28:34] = mac
    options = bytearray(b"\x63\x82\x53\x63")
    options.extend((53, 1, 1))
    ip = socket.inet_aton(requested_ip)
    options.extend((50, 4)); options.extend(ip)
    host = hostname.encode("ascii")
    options.extend((12, len(host))); options.extend(host)
    vendor = b"udhcp 1.19.4"
    options.extend((60, len(vendor))); options.extend(vendor)
    options.append(255)
    return bytes(fixed + options)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, required=True)
    args = parser.parse_args()
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.sendto(packet(bytes.fromhex("1840a4aef8f7"), "XD9500Q", "192.168.188.253"), (args.host, args.port))


if __name__ == "__main__":
    main()

