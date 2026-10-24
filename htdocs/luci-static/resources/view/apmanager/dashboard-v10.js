'use strict';
'require view';
'require rpc';
'require poll';
'require dom';
'require ui';

var callStatus = rpc.declare({
	object: 'apmanager',
	method: 'status',
	expect: { '': {} }
});

var callSetMode = rpc.declare({
	object: 'apmanager',
	method: 'set_mode',
	params: [ 'mode' ],
	expect: { '': {} }
});

var callGetPolicy = rpc.declare({
	object: 'apmanager', method: 'get_policy', expect: { '': {} }
});

var callSetPolicy = rpc.declare({
	object: 'apmanager', method: 'set_policy',
	params: [ 'download_mbps', 'upload_mbps' ], expect: { '': {} }
});

var callGetConfig = rpc.declare({
	object: 'apmanager', method: 'get_config', params: [ 'mac' ], expect: { '': {} }
});

var callApplyConfig = rpc.declare({
	object: 'apmanager', method: 'apply_config',
	params: [ 'mac', 'ssid', 'channel', 'htmode', 'txpower', 'hidden', 'isolate', 'maxassoc', 'key' ],
	expect: { '': {} }
});

function timeText(value) {
	if (!value)
		return '-';
	return new Date(value * 1000).toLocaleString();
}

function badge(status) {
	var online = status === 'online';
	return E('span', {
		'class': 'apm-status ' + (online ? 'is-online' : 'is-offline')
	}, [ E('i'), online ? _('在线') : _('离线') ]);
}

function svgIcon(name) {
	var files = {
		aps: 'wifi.svg',
		online: 'port_up.svg',
		offline: 'port_down.svg',
		users: 'ethernet.svg',
		router: 'switch.svg',
		ap: 'wifi.svg'
	};
	return E('img', {
		'class': 'apm-svg',
		'src': L.resource('icons/' + (files[name] || files.aps)),
		'alt': '',
		'aria-hidden': 'true'
	});
}

function durationText(seconds) {
	seconds = Number(seconds || 0);
	if (!seconds) return '-';
	var days = Math.floor(seconds / 86400);
	var hours = Math.floor((seconds % 86400) / 3600);
	var minutes = Math.floor((seconds % 3600) / 60);
	return (days ? days + _('天 ') : '') + (hours ? hours + _('小时 ') : '') + minutes + _('分钟');
}

function rateText(value) {
	return (!value || String(value).toLowerCase() === 'unknown') ? _('设备未上报') : value;
}

function speedText(bytesPerSecond) {
	var value = Number(bytesPerSecond || 0);
	if (value >= 1048576) return (value / 1048576).toFixed(value >= 10485760 ? 1 : 2) + ' MB/s';
	if (value >= 1024) return (value / 1024).toFixed(value >= 102400 ? 0 : 1) + ' KB/s';
	return Math.round(value) + ' B/s';
}

function statCard(icon, value, label, tone) {
	return E('div', { 'class': 'apm-stat apm-' + tone }, [
		E('div', { 'class': 'apm-stat-icon', 'aria-hidden': 'true' }, svgIcon(icon)),
		E('div', {}, [
			E('div', { 'class': 'apm-stat-value' }, String(value || 0)),
			E('div', { 'class': 'apm-stat-label' }, label)
		])
	]);
}

return view.extend({
	load: function() {
		return Promise.all([ callStatus(), callGetPolicy() ]);
	},

	render: function(data) {
		var status = data[0] || {};
		var policy = data[1] || {};
		var body = E('div', {}, this.renderContent(status));
		poll.add(L.bind(function() {
			return callStatus().then(L.bind(function(next) {
				dom.content(body, this.renderContent(next || {}));
			}, this));
		}, this), 3);
		return E([], [
			E('style', {}, '\
.apm-dashboard{display:grid;grid-template-columns:repeat(4,minmax(130px,1fr));gap:12px;margin:14px 0 20px}.apm-stat{display:flex;align-items:center;gap:13px;padding:16px;border-radius:10px;background:var(--background-color-high,#fff);border:1px solid rgba(127,127,127,.18);box-shadow:0 2px 8px rgba(0,0,0,.05)}.apm-stat-icon{width:42px;height:42px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:22px;background:rgba(25,118,210,.11)}.apm-stat-value{font-size:24px;font-weight:700;line-height:1.1}.apm-stat-label{opacity:.68;margin-top:4px}.apm-green .apm-stat-icon{background:rgba(46,160,67,.13)}.apm-red .apm-stat-icon{background:rgba(219,55,55,.12)}.apm-purple .apm-stat-icon{background:rgba(126,87,194,.14)}.apm-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.apm-topology{padding:20px 8px;overflow:hidden}.apm-root{display:flex;justify-content:center}.apm-node{border:1px solid rgba(127,127,127,.22);border-radius:12px;background:var(--background-color-high,#fff);box-shadow:0 2px 9px rgba(0,0,0,.06);padding:12px 15px}.apm-controller{min-width:230px;text-align:center;border-color:rgba(25,118,210,.45)}.apm-node-icon{font-size:25px}.apm-node-title{font-weight:700;margin:4px 0}.apm-muted{opacity:.65;font-size:12px}.apm-trunk{height:42px;width:2px;background:rgba(25,118,210,.45);margin:auto;position:relative}.apm-trunk span{position:absolute;white-space:nowrap;left:12px;top:10px;font-size:11px;opacity:.65}.apm-ap-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:10px;position:relative}.apm-ap{position:relative;padding-left:42px}.apm-ap-icon{position:absolute;left:13px;top:13px;font-size:20px}.apm-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:#d33}.apm-dot.online{background:#2ea043;box-shadow:0 0 0 3px rgba(46,160,67,.14)}.apm-client-num{font-size:18px;font-weight:700;color:#1976d2}.apm-client-list{margin:4px 0 0;padding-left:16px;font-size:12px}.apm-section-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.apm-table-wrap{overflow-x:auto}@media(max-width:760px){.apm-dashboard{grid-template-columns:repeat(2,1fr)}.apm-ap-grid{grid-template-columns:1fr}.apm-stat{padding:12px}.apm-stat-value{font-size:20px}}'),
			E('style', {}, '\
.apm-toolbar{padding:14px 18px;border-radius:14px;background:linear-gradient(135deg,#0f2744,#164c7e);color:#fff;box-shadow:0 8px 24px rgba(8,40,74,.18)}.apm-toolbar .apm-muted{color:rgba(255,255,255,.68);opacity:1}.apm-status{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:999px;font-size:12px;font-weight:600}.apm-status i{width:7px;height:7px;border-radius:50%;background:currentColor}.apm-status.is-online{color:#16794b;background:#e8f7ef}.apm-status.is-offline{color:#b33a3a;background:#fdecec}.apm-toolbar .apm-status.is-online{color:#b7f7d4;background:rgba(32,190,110,.17)}.apm-dashboard{gap:14px}.apm-stat{min-height:78px;border:0;border-radius:14px;box-shadow:0 4px 18px rgba(22,45,72,.08);position:relative;overflow:hidden}.apm-stat:after{content:"";position:absolute;right:-22px;bottom:-32px;width:85px;height:85px;border-radius:50%;background:currentColor;opacity:.045}.apm-stat-icon{width:46px;height:46px;border-radius:13px;color:#277bd3}.apm-green .apm-stat-icon{color:#15925b}.apm-red .apm-stat-icon{color:#d44b4b}.apm-purple .apm-stat-icon{color:#7757c8}.apm-svg{width:24px;height:24px}.apm-stat-value{font-size:27px;letter-spacing:-.5px}.cbi-section{border-radius:14px!important;box-shadow:0 4px 18px rgba(22,45,72,.06)!important;border:1px solid rgba(120,145,170,.14)!important;overflow:hidden}.apm-section-head{padding-bottom:12px;border-bottom:1px solid rgba(127,127,127,.12)}.apm-topology{background:linear-gradient(180deg,rgba(30,115,190,.035),transparent);padding:24px 16px}.apm-node{border:1px solid rgba(75,125,175,.17);box-shadow:none;border-radius:11px;transition:.15s ease}.apm-node:hover{transform:translateY(-2px);box-shadow:0 7px 18px rgba(25,70,115,.1)}.apm-controller{border:0;background:linear-gradient(135deg,#1764a6,#2187c9);color:#fff;box-shadow:0 8px 22px rgba(28,108,171,.24)}.apm-controller .apm-muted{color:rgba(255,255,255,.72);opacity:1}.apm-node-icon{display:flex;justify-content:center;color:inherit}.apm-node-icon .apm-svg{width:28px;height:28px}.apm-ap-icon{color:#3785c7}.apm-ap-icon .apm-svg{width:22px;height:22px}.apm-trunk{background:linear-gradient(#2187c9,#8abbdc)}.apm-ap-grid:before{content:"";position:absolute;left:4%;right:4%;top:-1px;height:1px;background:rgba(45,125,185,.28)}.apm-ap{padding:15px 14px 14px 46px}.apm-client-num{color:#176eae}.table .tr{border-color:rgba(127,127,127,.1)!important}.table .tr:hover:not(.table-titles){background:rgba(35,125,190,.045)}.table-titles{background:rgba(35,105,160,.06);font-size:12px;text-transform:none}.table .td,.table .th{padding:11px 10px!important}.btn{border-radius:8px!important}@media(max-width:760px){.apm-toolbar{padding:13px}.apm-topology{padding:18px 8px}.apm-ap-grid:before{display:none}}'),
			E('style', {}, '\
.apm-page-title{display:flex;align-items:center;gap:12px;margin:6px 0 4px}.apm-page-title h2{margin:0}.apm-title-icon{display:flex;width:44px;height:44px;align-items:center;justify-content:center;border-radius:13px;background:linear-gradient(135deg,#1673bd,#28a0d6);box-shadow:0 7px 18px rgba(22,115,189,.24)}.apm-title-icon .apm-svg{width:27px;height:27px;filter:brightness(0) invert(1)}.apm-svg{display:block;width:25px;height:25px;object-fit:contain}.apm-stat-icon .apm-svg{width:27px;height:27px}.apm-node-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:9px;padding-top:9px;border-top:1px solid rgba(80,125,165,.13)}.apm-node-rate{font-size:11px;line-height:1.55;color:#52708a;white-space:nowrap}.apm-controller .apm-svg{filter:brightness(0) invert(1)}.apm-ap-grid{row-gap:14px}.apm-ap{min-height:104px}.apm-section-head h3{margin:0}.apm-dashboard{grid-template-columns:repeat(6,minmax(125px,1fr))}@media(max-width:1100px){.apm-dashboard{grid-template-columns:repeat(3,1fr)}}@media(max-width:600px){.apm-dashboard{grid-template-columns:repeat(2,1fr)}.apm-node-meta{align-items:flex-end;flex-direction:column}}'),
			E('div', { 'class': 'apm-page-title' }, [
				E('span', { 'class': 'apm-title-icon' }, svgIcon('aps')),
				E('h2', {}, _('AP 管理'))
			]),
			E('div', { 'class': 'cbi-map-descr' },
				_('LAFALINK 私有 AC：地址接管、SNMP 心跳、关联终端统计与逻辑拓扑。')),
			this.renderPolicy(policy),
			body
		]);
	},

	renderPolicy: function(policy) {
		var download = E('input', { 'class': 'cbi-input-text', 'type': 'number', 'min': 0, 'max': 1000, 'value': policy.download_mbps || 0 });
		var upload = E('input', { 'class': 'cbi-input-text', 'type': 'number', 'min': 0, 'max': 1000, 'value': policy.upload_mbps || 0 });
		return E('div', { 'class': 'cbi-section', 'style': 'margin-top:14px' }, [
			E('div', { 'class': 'apm-section-head' }, [ E('h3', {}, _('客户端带宽策略')), E('span', { 'class': 'apm-muted' }, _('对每台无线终端分别生效；0 表示不限速')) ]),
			E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, _('下载上限（Mbps）')), E('div', { 'class': 'cbi-value-field' }, download) ]),
			E('div', { 'class': 'cbi-value' }, [ E('label', { 'class': 'cbi-value-title' }, _('上传上限（Mbps）')), E('div', { 'class': 'cbi-value-field' }, upload) ]),
			E('div', { 'class': 'right' }, E('button', {
				'class': 'btn cbi-button-positive',
				'click': ui.createHandlerFn(this, function() {
					var down = Number(download.value), up = Number(upload.value);
					if (!Number.isInteger(down) || !Number.isInteger(up) || down < 0 || up < 0 || down > 1000 || up > 1000)
						return ui.addNotification(null, E('p', {}, _('请输入 0–1000 的整数')), 'error');
					return callSetPolicy(String(down), String(up)).then(function(res) {
						if (!res || !res.ok) throw new Error((res && res.error) || _('保存失败'));
						ui.addNotification(null, E('p', {}, _('带宽策略已保存并立即生效')), 'info');
					}).catch(function(err) { ui.addNotification(null, E('p', {}, err.message), 'error'); });
				})
			}, _('保存带宽策略')))
		]);
	},

	renderContent: function(data) {
		var devices = data.devices || [];
		var nextMode = data.mode === 'active' ? 'passive' : 'active';
		var deviceRows = devices.map(function(ap) {
			var configButtonAttrs = {
				'class': 'btn cbi-button-action',
				'click': ui.createHandlerFn(this, function() { return this.showConfigDialog(ap); })
			};
			if (ap.status !== 'online')
				configButtonAttrs.disabled = 'disabled';
			return E('div', { 'class': 'tr' }, [
				E('div', { 'class': 'td' }, ap.model || '-'),
				E('div', { 'class': 'td' }, ap.mac || '-'),
				E('div', { 'class': 'td' }, ap.original_requested_ip || '-'),
				E('div', { 'class': 'td' }, ap.assigned_ip || '-'),
				E('div', { 'class': 'td' }, ap.protocol_state || '-'),
				E('div', { 'class': 'td' }, String(ap.client_count || 0)),
				E('div', { 'class': 'td' }, badge(ap.status)),
				E('div', { 'class': 'td' }, String(ap.discoveries || 0)),
				E('div', { 'class': 'td' }, timeText(ap.last_seen)),
				E('div', { 'class': 'td' }, E('button', configButtonAttrs, _('配置')))
			]);
		}, this);
		if (!deviceRows.length) {
			deviceRows.push(E('div', { 'class': 'tr placeholder' }, [
				E('div', { 'class': 'td', 'colspan': 10 }, _('尚未发现 AP'))
			]));
		}
		var topologyCards = devices.map(function(ap) {
			var apUp = 0;
			var apDown = 0;
			(ap.clients || []).forEach(function(client) {
				apUp += Number(client.up_bps || 0);
				apDown += Number(client.down_bps || 0);
			});
			return E('div', { 'class': 'apm-node apm-ap' }, [
				E('div', { 'class': 'apm-ap-icon', 'aria-hidden': 'true' }, svgIcon('ap')),
				E('div', { 'class': 'apm-node-title' }, [
					E('span', { 'class': 'apm-dot ' + (ap.status || '') }),
					ap.assigned_ip || ap.mac || '-'
				]),
				E('div', { 'class': 'apm-muted' }, ap.mac || '-'),
				E('div', { 'class': 'apm-node-meta' }, [
					E('div', {}, [ E('span', { 'class': 'apm-client-num' }, String(ap.client_count || 0)), ' ', _('位用户') ]),
					E('div', { 'class': 'apm-node-rate' }, [
						E('div', {}, '↑ ' + speedText(apUp)),
						E('div', {}, '↓ ' + speedText(apDown))
					])
				])
			]);
		});
		var clientRows = [];
		devices.forEach(function(ap) {
			(ap.clients || []).forEach(function(client) {
				clientRows.push(E('div', { 'class': 'tr' }, [
					E('div', { 'class': 'td' }, ap.assigned_ip || '-'),
					E('div', { 'class': 'td' }, client.hostname || _('未知设备')),
					E('div', { 'class': 'td' }, client.mac || '-'),
					E('div', { 'class': 'td' }, client.ip || '-'),
					E('div', { 'class': 'td' }, client.ssid || '-'),
					E('div', { 'class': 'td' }, client.signal || '-'),
					E('div', { 'class': 'td apm-rate' }, speedText(client.up_bps)),
					E('div', { 'class': 'td apm-rate' }, speedText(client.down_bps)),
					E('div', { 'class': 'td' }, durationText(client.ass_time))
				]));
			});
		});
		if (!clientRows.length) clientRows.push(E('div', { 'class': 'tr placeholder' }, [
			E('div', { 'class': 'td', 'colspan': 9 }, _('当前没有已关联终端，或采集尚未完成'))
		]));
		return [
			E('div', { 'class': 'apm-toolbar' }, [
				E('div', {}, [ E('strong', {}, _('AP 控制器')), ' ', badge(data.service === 'running' ? 'online' : 'offline'),
					E('span', { 'class': 'apm-muted', 'style': 'margin-left:10px' }, _('模式：') + (data.mode || '-')) ]),
				E('div', {}, [
					E('button', {
						'class': 'btn ' + (nextMode === 'active' ? 'cbi-button-positive' : 'cbi-button-neutral'),
						'click': ui.createHandlerFn(this, function() {
							ui.showModal(_('正在切换控制器模式…'), [ E('p', { 'class': 'spinning' }, _('请稍候')) ]);
							return callSetMode(nextMode).then(function(result) {
								ui.hideModal();
								if (!result || !result.ok)
									throw new Error((result && result.error) || _('切换失败'));
								ui.addNotification(null, E('p', {}, _('控制器已切换为：') + result.mode), 'info');
							}).catch(function(err) {
								ui.hideModal();
								ui.addNotification(null, E('p', {}, err.message), 'error');
							});
						})
					}, nextMode === 'active' ? _('启用主动接管') : _('切回被动监听'))
				])
			]),
			E('div', { 'class': 'apm-dashboard' }, [
				statCard('aps', data.total, _('已管理 AP'), 'blue'),
				statCard('online', data.online, _('在线 AP'), 'green'),
				statCard('offline', data.offline, _('离线 AP'), 'red'),
				statCard('users', data.total_clients, _('当前用户'), 'purple'),
				statCard('online', speedText(data.total_up_bps), _('实时上传'), 'green'),
				statCard('aps', speedText(data.total_down_bps), _('实时下载'), 'blue')
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('div', { 'class': 'apm-section-head' }, [ E('h3', {}, _('网络逻辑拓扑')), E('span', { 'class': 'apm-muted' }, _('自动刷新 · 非物理端口拓扑')) ]),
				E('div', { 'class': 'apm-topology' }, [
					E('div', { 'class': 'apm-root' }, [ E('div', { 'class': 'apm-node apm-controller' }, [
						E('div', { 'class': 'apm-node-icon' }, svgIcon('router')), E('div', { 'class': 'apm-node-title' }, _('iStoreOS AP 控制器')),
						E('div', { 'class': 'apm-muted' }, '10.10.0.1 · br-lan')
					]) ]),
					E('div', { 'class': 'apm-trunk' }, [ E('span', {}, _('电网 PoE / LAN')) ]),
					E('div', { 'class': 'apm-ap-grid' }, topologyCards)
				])
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('div', { 'class': 'apm-section-head' }, [ E('h3', {}, _('AP 设备')), E('span', { 'class': 'apm-muted' }, _('客户端统计：') + timeText(data.clients_updated_at)) ]),
				E('div', { 'class': 'table apm-table-wrap' }, [
					E('div', { 'class': 'tr table-titles' }, [
						E('div', { 'class': 'th' }, _('型号')),
						E('div', { 'class': 'th' }, _('MAC')),
						E('div', { 'class': 'th' }, _('原始请求 IP')),
						E('div', { 'class': 'th' }, _('分配 IP')),
						E('div', { 'class': 'th' }, _('协议状态')),
						E('div', { 'class': 'th' }, _('用户数')),
						E('div', { 'class': 'th' }, _('状态')),
						E('div', { 'class': 'th' }, _('发现次数')),
						E('div', { 'class': 'th' }, _('最后发现')),
						E('div', { 'class': 'th' }, _('管理'))
					])
				].concat(deviceRows))
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('div', { 'class': 'apm-section-head' }, [
					E('h3', {}, _('在线客户端')),
					E('span', { 'class': 'apm-muted' }, _('3 秒采样 · iStoreOS 网桥实际吞吐量'))
				]),
				E('div', { 'class': 'table apm-table-wrap' }, [ E('div', { 'class': 'tr table-titles' }, [
					E('div', { 'class': 'th' }, _('接入 AP')), E('div', { 'class': 'th' }, _('设备名称')),
					E('div', { 'class': 'th' }, _('客户端 MAC')),
					E('div', { 'class': 'th' }, _('客户端 IP')), E('div', { 'class': 'th' }, _('SSID')),
					E('div', { 'class': 'th' }, _('信号')), E('div', { 'class': 'th' }, _('实时上传')),
					E('div', { 'class': 'th' }, _('实时下载')), E('div', { 'class': 'th' }, _('连接时长'))
				]) ].concat(clientRows))
			])
		];
	},

	showConfigDialog: function(ap) {
		ui.showModal(_('读取 AP 配置'), [ E('p', { 'class': 'spinning' }, _('正在安全读取当前配置…')) ]);
		return callGetConfig(ap.mac).then(L.bind(function(cfg) {
			if (!cfg || !cfg.ok) throw new Error((cfg && cfg.error) || _('读取失败'));
			var ssid = E('input', { 'class': 'cbi-input-text', 'value': cfg.ssid || '', 'maxlength': 32 });
			var channel = E('select', { 'class': 'cbi-input-select' }, [ 'auto','1','2','3','4','5','6','7','8','9','10','11','12','13' ].map(function(v) {
				return E('option', { 'value': v, 'selected': String(cfg.channel) === v ? '' : null }, v === 'auto' ? _('自动') : v);
			}));
			var htmode = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'HT20', 'selected': cfg.htmode === 'HT20' ? '' : null }, '20 MHz'),
				E('option', { 'value': 'HT40', 'selected': cfg.htmode === 'HT40' ? '' : null }, '40 MHz')
			]);
			var power = E('input', { 'class': 'cbi-input-text', 'type': 'number', 'min': 1, 'max': 30, 'value': cfg.txpower || 30 });
			var hidden = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': '0', 'selected': cfg.hidden === '0' ? '' : null }, _('广播 SSID')),
				E('option', { 'value': '1', 'selected': cfg.hidden === '1' ? '' : null }, _('隐藏 SSID'))
			]);
			var isolate = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': '1', 'selected': cfg.isolate === '1' ? '' : null }, _('启用客户端隔离')),
				E('option', { 'value': '0', 'selected': cfg.isolate === '0' ? '' : null }, _('允许客户端互访'))
			]);
			var maxassoc = E('input', { 'class': 'cbi-input-text', 'type': 'number', 'min': 0, 'max': 128, 'value': cfg.maxassoc || 0 });
			var key = E('input', { 'class': 'cbi-input-text', 'type': 'password', 'placeholder': _('留空则保持现有密码'), 'maxlength': 63, 'autocomplete': 'new-password' });
			var row = function(label, control, hint) { return E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, label), E('div', { 'class': 'cbi-value-field' }, [ control, hint ? E('div', { 'class': 'cbi-value-description' }, hint) : '' ])
			]); };
			ui.showModal(_('配置 AP ') + (ap.assigned_ip || ap.mac), [
				E('div', { 'class': 'alert-message warning' }, _('当前仅开放单台 2.4 GHz 主 VAP。提交前自动备份，写入后重新读取校验；校验不一致会尝试回滚。')),
				row(_('SSID'), ssid), row(_('新无线密码'), key, cfg.has_key ? _('已设置密码；留空保持不变') : _('当前未检测到密码')),
				row(_('信道'), channel), row(_('带宽'), htmode), row(_('发射功率'), power, _('范围 1–30')),
				row(_('SSID 广播'), hidden), row(_('无线客户端隔离'), isolate, _('阻止同一 AP 下的终端直接互访')),
				row(_('最大客户端数'), maxassoc, _('负载软上限；0 表示设备默认/不限')),
				E('div', { 'class': 'right' }, [
					E('button', { 'class': 'btn', 'click': ui.hideModal }, _('取消')),
					' ',
					E('button', { 'class': 'btn cbi-button-positive', 'click': ui.createHandlerFn(this, function() {
						ui.showModal(_('正在下发并校验配置'), [ E('p', { 'class': 'spinning' }, _('请勿断开 AP 电源或网络…')) ]);
						return callApplyConfig(ap.mac, ssid.value, channel.value, htmode.value, String(power.value), hidden.value,
							isolate.value, String(maxassoc.value), key.value).then(function(res) {
							ui.hideModal();
							if (!res || !res.ok) throw new Error((res && res.error) || _('配置失败'));
							ui.addNotification(null, E('p', {}, _('配置已写入并验证；备份：') + res.backup), 'info');
						}).catch(function(err) {
							ui.hideModal(); ui.addNotification(null, E('p', {}, err.message), 'error');
						});
					}) }, _('备份并应用'))
				])
			]);
		}, this)).catch(function(err) {
			ui.hideModal(); ui.addNotification(null, E('p', {}, err.message), 'error');
		});
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
