include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-apmanager
PKG_VERSION:=0.2.0
PKG_RELEASE:=1

include $(INCLUDE_DIR)/package.mk

define Package/luci-app-apmanager
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=AP Manager for LAFALINK FIT APs
  DEPENDS:=+rpcd +rpcd-mod-file +uci +lua +luci-lib-jsonc +libubox-lua
endef

define Package/luci-app-apmanager/description
  LAFALINK AP controller with safe single-AP configuration, monitoring and LuCI management.
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
	$(CP) ./src/apmanagerd.c $(PKG_BUILD_DIR)/
endef

define Build/Compile
	$(TARGET_CC) $(TARGET_CPPFLAGS) $(TARGET_CFLAGS) -std=c11 -Wall -Wextra \
		-o $(PKG_BUILD_DIR)/apmanagerd $(PKG_BUILD_DIR)/apmanagerd.c $(TARGET_LDFLAGS)
endef

define Package/luci-app-apmanager/install
	$(INSTALL_DIR) $(1)/usr/sbin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/apmanagerd $(1)/usr/sbin/apmanagerd
	$(CP) ./files/* $(1)/
	$(INSTALL_BIN) ./files/usr/sbin/apmanagerd-lua $(1)/usr/sbin/apmanagerd-lua
	$(INSTALL_DIR) $(1)/www
	$(CP) ./htdocs/* $(1)/www/
endef

$(eval $(call BuildPackage,luci-app-apmanager))
