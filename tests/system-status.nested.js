const gc = () => { for (let i = 0; i < 3; i++) imports.system.gc(); };
const text = actor => actor.get_children().flatMap(c => c.mapped ? (c.text !== undefined && c.text !== null ? [c.text] : text(c)) : []);
const panel = () => `${text(applet.actor).join(' ')} | width ${applet.actor.width}`;
if (step < 3) return panel();
if (step === 3) { applet.on_applet_clicked(); return 'menu open'; }
if (step < 7) return 'menu open: ' + text(applet.menu.actor).join(' | ');
if (step === 7) { applet.menu.close(false); applet._switches.forEach(s => s.item.toggle()); return 'all off: ' + panel(); }
if (step === 8) { applet._switches.forEach(s => s.item.toggle()); return 'all on: ' + panel(); }
if (step === 9) { applet._render({ cpu: { usage: 100, threads: [], temperature: 97 }, gpu: { usage: 100, temperature: 84 }, memory: { percent: 90, used: 1, total: 2, swapUsed: 0, swapTotal: 0 } }); return 'extreme: ' + panel(); }
if (step === 10) { applet._render({ cpu: { usage: null, threads: [], temperature: null }, gpu: { usage: null, temperature: null }, memory: null }); return 'no data: ' + panel(); }
if (step < 32) {
    for (let i = 0; i < 20; i++) applet._sample();
    if (step % 3 === 0) applet.on_applet_clicked();
    if (step % 6 === 0) imports.ui.extension.reloadExtension('system-status@hebert', imports.ui.extension.Type.APPLET);
    gc();
    return `stress ${step}`;
}
return 'done ' + panel();
