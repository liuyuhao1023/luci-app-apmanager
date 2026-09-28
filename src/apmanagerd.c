#define _POSIX_C_SOURCE 200809L

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <getopt.h>
#include <net/if.h>
#include <signal.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <time.h>
#include <unistd.h>

#ifndef PATH_MAX
#define PATH_MAX 4096
#endif

#define MAX_APS 256
#define MAX_PACKET 2048
#define DHCP_FIXED_LEN 236
#define DHCP_OPTIONS_OFFSET 240

struct ap_record {
    uint8_t mac[6];
    char hostname[128];
    char vendor[128];
    struct in_addr requested_ip;
    uint8_t dhcp_type;
    time_t first_seen;
    time_t last_seen;
    uint64_t discoveries;
};

struct app_config {
    const char *interface;
    const char *state_path;
    const char *mode;
    unsigned port;
    unsigned offline_timeout;
    bool foreground;
};

static volatile sig_atomic_t running = 1;
static struct ap_record aps[MAX_APS];
static size_t ap_count;

static void on_signal(int signo) {
    (void)signo;
    running = 0;
}

static uint32_t read_be32(const uint8_t *p) {
    return ((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) |
           ((uint32_t)p[2] << 8) | (uint32_t)p[3];
}

static void copy_option(char *dst, size_t dst_len, const uint8_t *src, size_t src_len) {
    size_t n = src_len < dst_len - 1 ? src_len : dst_len - 1;
    size_t i;
    for (i = 0; i < n; i++) {
        unsigned char c = src[i];
        dst[i] = (c >= 32 && c <= 126) ? (char)c : '?';
    }
    dst[n] = '\0';
}

static bool parse_discovery(const uint8_t *packet, size_t len, struct ap_record *out) {
    size_t pos;
    if (len < DHCP_OPTIONS_OFFSET || packet[0] != 1 || packet[1] != 1 || packet[2] < 6)
        return false;
    if (read_be32(packet + DHCP_FIXED_LEN) != 0x63825363U)
        return false;

    memset(out, 0, sizeof(*out));
    memcpy(out->mac, packet + 28, 6);
    pos = DHCP_OPTIONS_OFFSET;
    while (pos < len) {
        uint8_t code = packet[pos++];
        uint8_t option_len;
        if (code == 0) continue;
        if (code == 255) break;
        if (pos >= len) return false;
        option_len = packet[pos++];
        if ((size_t)option_len > len - pos) return false;
        switch (code) {
        case 12:
            copy_option(out->hostname, sizeof(out->hostname), packet + pos, option_len);
            break;
        case 50:
            if (option_len == 4) memcpy(&out->requested_ip, packet + pos, 4);
            break;
        case 53:
            if (option_len == 1) out->dhcp_type = packet[pos];
            break;
        case 60:
            copy_option(out->vendor, sizeof(out->vendor), packet + pos, option_len);
            break;
        default:
            break;
        }
        pos += option_len;
    }
    return out->dhcp_type == 1;
}

static struct ap_record *upsert_ap(const struct ap_record *incoming, time_t now) {
    size_t i;
    for (i = 0; i < ap_count; i++) {
        if (memcmp(aps[i].mac, incoming->mac, 6) == 0) {
            time_t first = aps[i].first_seen;
            uint64_t count = aps[i].discoveries;
            aps[i] = *incoming;
            aps[i].first_seen = first;
            aps[i].last_seen = now;
            aps[i].discoveries = count + 1;
            return &aps[i];
        }
    }
    if (ap_count >= MAX_APS) return NULL;
    aps[ap_count] = *incoming;
    aps[ap_count].first_seen = now;
    aps[ap_count].last_seen = now;
    aps[ap_count].discoveries = 1;
    return &aps[ap_count++];
}

static void json_string(FILE *fp, const char *s) {
    const unsigned char *p = (const unsigned char *)s;
    fputc('"', fp);
    while (*p) {
        switch (*p) {
        case '"': fputs("\\\"", fp); break;
        case '\\': fputs("\\\\", fp); break;
        case '\b': fputs("\\b", fp); break;
        case '\f': fputs("\\f", fp); break;
        case '\n': fputs("\\n", fp); break;
        case '\r': fputs("\\r", fp); break;
        case '\t': fputs("\\t", fp); break;
        default:
            if (*p < 32) fprintf(fp, "\\u%04x", *p);
            else fputc(*p, fp);
        }
        p++;
    }
    fputc('"', fp);
}

static int ensure_parent(const char *path) {
    char copy[PATH_MAX];
    char *slash;
    if (strlen(path) >= sizeof(copy)) return -1;
    strcpy(copy, path);
    slash = strrchr(copy, '/');
    if (!slash || slash == copy) return 0;
    *slash = '\0';
    if (mkdir(copy, 0755) == 0 || errno == EEXIST) return 0;
    return -1;
}

static int write_state(const struct app_config *cfg) {
    char tmp[PATH_MAX];
    FILE *fp;
    size_t i;
    time_t now = time(NULL);
    unsigned online = 0;
    if (ensure_parent(cfg->state_path) < 0) return -1;
    if (snprintf(tmp, sizeof(tmp), "%s.tmp.%ld", cfg->state_path, (long)getpid()) >= (int)sizeof(tmp)) return -1;
    fp = fopen(tmp, "w");
    if (!fp) return -1;
    for (i = 0; i < ap_count; i++)
        if ((unsigned)(now - aps[i].last_seen) <= cfg->offline_timeout) online++;
    fprintf(fp, "{\"service\":\"running\",\"mode\":");
    json_string(fp, cfg->mode);
    fprintf(fp, ",\"interface\":");
    json_string(fp, cfg->interface ? cfg->interface : "");
    fprintf(fp, ",\"port\":%u,\"updated_at\":%ld,\"total\":%zu,\"online\":%u,\"offline\":%zu,\"devices\":[",
            cfg->port, (long)now, ap_count, online, ap_count - online);
    for (i = 0; i < ap_count; i++) {
        char mac[18];
        char ip[INET_ADDRSTRLEN] = "";
        bool is_online = (unsigned)(now - aps[i].last_seen) <= cfg->offline_timeout;
        snprintf(mac, sizeof(mac), "%02X:%02X:%02X:%02X:%02X:%02X",
                 aps[i].mac[0], aps[i].mac[1], aps[i].mac[2], aps[i].mac[3], aps[i].mac[4], aps[i].mac[5]);
        if (aps[i].requested_ip.s_addr) inet_ntop(AF_INET, &aps[i].requested_ip, ip, sizeof(ip));
        if (i) fputc(',', fp);
        fprintf(fp, "{\"mac\":"); json_string(fp, mac);
        fprintf(fp, ",\"model\":"); json_string(fp, aps[i].hostname);
        fprintf(fp, ",\"requested_ip\":"); json_string(fp, ip);
        fprintf(fp, ",\"client\":"); json_string(fp, aps[i].vendor);
        fprintf(fp, ",\"status\":\"%s\",\"first_seen\":%ld,\"last_seen\":%ld,\"discoveries\":%llu}",
                is_online ? "online" : "offline", (long)aps[i].first_seen, (long)aps[i].last_seen,
                (unsigned long long)aps[i].discoveries);
    }
    fputs("]}\n", fp);
    if (fflush(fp) != 0 || fsync(fileno(fp)) != 0 || fclose(fp) != 0) {
        unlink(tmp);
        return -1;
    }
    if (rename(tmp, cfg->state_path) != 0) {
        unlink(tmp);
        return -1;
    }
    return 0;
}

static void usage(FILE *fp, const char *name) {
    fprintf(fp, "Usage: %s [--interface IFACE] [--port PORT] [--state PATH] [--offline-timeout SEC] [--mode passive] [--foreground]\n", name);
}

static int parse_args(int argc, char **argv, struct app_config *cfg) {
    static const struct option options[] = {
        {"interface", required_argument, NULL, 'i'}, {"port", required_argument, NULL, 'p'},
        {"state", required_argument, NULL, 's'}, {"offline-timeout", required_argument, NULL, 't'},
        {"mode", required_argument, NULL, 'm'}, {"foreground", no_argument, NULL, 'f'},
        {"help", no_argument, NULL, 'h'}, {NULL, 0, NULL, 0}
    };
    int c;
    while ((c = getopt_long(argc, argv, "i:p:s:t:m:fh", options, NULL)) != -1) {
        char *end = NULL;
        unsigned long value;
        switch (c) {
        case 'i': cfg->interface = optarg; break;
        case 's': cfg->state_path = optarg; break;
        case 'm': cfg->mode = optarg; break;
        case 'f': cfg->foreground = true; break;
        case 'p': case 't':
            errno = 0; value = strtoul(optarg, &end, 10);
            if (errno || !end || *end || value == 0 || value > 65535) return -1;
            if (c == 'p') cfg->port = (unsigned)value; else cfg->offline_timeout = (unsigned)value;
            break;
        case 'h': usage(stdout, argv[0]); exit(0);
        default: return -1;
        }
    }
    return strcmp(cfg->mode, "passive") == 0 ? 0 : -1;
}

int main(int argc, char **argv) {
    struct app_config cfg = {NULL, "/tmp/apmanager/state.json", "passive", 9090, 15, false};
    struct sockaddr_in addr;
    int fd, yes = 1;
    time_t last_write = 0;
    if (parse_args(argc, argv, &cfg) < 0) {
        fprintf(stderr, "Only validated passive mode is available.\n");
        usage(stderr, argv[0]);
        return 2;
    }
    signal(SIGINT, on_signal); signal(SIGTERM, on_signal);
    fd = socket(AF_INET, SOCK_DGRAM, 0);
    if (fd < 0) { perror("socket"); return 1; }
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
#ifdef SO_BINDTODEVICE
    if (cfg.interface && *cfg.interface && setsockopt(fd, SOL_SOCKET, SO_BINDTODEVICE, cfg.interface, strlen(cfg.interface) + 1) < 0) {
        perror("SO_BINDTODEVICE"); close(fd); return 1;
    }
#endif
    memset(&addr, 0, sizeof(addr)); addr.sin_family = AF_INET; addr.sin_addr.s_addr = htonl(INADDR_ANY); addr.sin_port = htons((uint16_t)cfg.port);
    if (bind(fd, (struct sockaddr *)&addr, sizeof(addr)) < 0) { perror("bind"); close(fd); return 1; }
    if (write_state(&cfg) < 0) perror("write_state");
    fprintf(stderr, "apmanagerd passive listener on UDP %u%s%s\n", cfg.port, cfg.interface ? " interface " : "", cfg.interface ? cfg.interface : "");
    while (running) {
        uint8_t packet[MAX_PACKET];
        struct ap_record parsed;
        struct timeval tv = {1, 0};
        ssize_t n;
        setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
        n = recv(fd, packet, sizeof(packet), 0);
        if (n > 0 && parse_discovery(packet, (size_t)n, &parsed)) {
            upsert_ap(&parsed, time(NULL));
            if (write_state(&cfg) < 0) perror("write_state");
            last_write = time(NULL);
        } else if (n < 0 && errno != EAGAIN && errno != EWOULDBLOCK && errno != EINTR) {
            perror("recv");
        }
        if (time(NULL) - last_write >= 1) {
            if (write_state(&cfg) < 0) perror("write_state");
            last_write = time(NULL);
        }
    }
    write_state(&cfg);
    close(fd);
    return 0;
}

