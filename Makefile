CC ?= cc
CFLAGS ?= -O2 -Wall -Wextra -Werror -std=c11
CPPFLAGS ?=
LDFLAGS ?=
BUILD_DIR ?= build

.PHONY: all clean test

all: $(BUILD_DIR)/apmanagerd

$(BUILD_DIR):
	mkdir -p $@

$(BUILD_DIR)/apmanagerd: src/apmanagerd.c | $(BUILD_DIR)
	$(CC) $(CPPFLAGS) $(CFLAGS) -o $@ $< $(LDFLAGS)

test: $(BUILD_DIR)/apmanagerd
	sh tests/run-tests.sh

clean:
	$(RM) -r $(BUILD_DIR)

