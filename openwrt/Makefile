include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-apmanager
PKG_VERSION:=0.1.0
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
  Passive LAFALINK AP discovery daemon and LuCI status page.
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
	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/apmanager
	$(INSTALL_DATA) ./htdocs/luci-static/resources/view/apmanager/overview.js \
		$(1)/www/luci-static/resources/view/apmanager/overview.js
endef

$(eval $(call BuildPackage,luci-app-apmanager))
