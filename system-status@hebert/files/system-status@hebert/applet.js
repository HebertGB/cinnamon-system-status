const Applet = imports.ui.applet;
const Cairo = imports.cairo;
const Gettext = imports.gettext;
const GLib = imports.gi.GLib;
const PopupMenu = imports.ui.popupMenu;
const Settings = imports.ui.settings;
const St = imports.gi.St;
const Util = imports.misc.util;

// Cinnamon 6.8 and later have getCurrentExtension(); earlier versions only have require().
const Extension = imports.ui.extension;
const Me = Extension.getCurrentExtension ? Extension.getCurrentExtension() : null;
const Metrics = Me ? Me.imports.metrics : require('./metrics');
const Sampling = Me ? Me.imports.sampler : require('./sampler');

const UUID = 'system-status@hebert';
const HISTORY_LENGTH = 90;
const MEMORY_WARM = 85, MEMORY_HOT = 95;   // percent
const COLORS = { cpu: [0.35, 0.68, 1.0], gpu: [0.75, 0.55, 1.0], memory: [0.36, 0.83, 0.55] };

Gettext.bindtextdomain(UUID, GLib.get_home_dir() + '/.local/share/locale');

function _(text) {
    return Gettext.dgettext(UUID, text);
}

function formatUsed(used, total) {
    return _('%s of %s GB').format(Metrics.formatGigabytes(used), Metrics.formatGigabytes(total));
}

function setLevel(actor, level) {
    ['warm', 'hot'].forEach(name => {
        if (name === level) actor.add_style_class_name(`system-status-${name}`);
        else actor.remove_style_class_name(`system-status-${name}`);
    });
}

// Usage over time, always on a 0-100% scale. The newest value is on the right edge.
function drawHistory(area, history, color) {
    const cr = area.get_context();
    const [width, height] = area.get_surface_size();
    const [r, g, b] = color;
    const pad = 1.5 * global.ui_scale;
    cr.setSourceRGBA(1, 1, 1, 0.05);
    cr.rectangle(0, 0, width, height);
    cr.fill();
    if (history.length > 1) {
        const x = i => width - (history.length - 1 - i) * width / (HISTORY_LENGTH - 1);
        const y = value => pad + (1 - value / 100) * (height - 2 * pad);
        const trace = () => history.forEach((value, i) => i ? cr.lineTo(x(i), y(value)) : cr.moveTo(x(i), y(value)));
        trace();
        cr.lineTo(width, height);
        cr.lineTo(x(0), height);
        cr.closePath();
        cr.setSourceRGBA(r, g, b, 0.22);
        cr.fill();
        trace();
        cr.setSourceRGBA(r, g, b, 1);
        cr.setLineWidth(pad);
        cr.setLineJoin(Cairo.LineJoin.ROUND);
        cr.stroke();
    }
    cr.$dispose();
}

function drawThreads(area, threads, color) {
    const cr = area.get_context();
    const [width, height] = area.get_surface_size();
    const gap = 3 * global.ui_scale;
    const bar = (width - gap * (threads.length - 1)) / threads.length;
    threads.forEach((usage, i) => {
        const x = i * (bar + gap);
        const filled = Math.max(1, usage / 100 * height);
        cr.setSourceRGBA(1, 1, 1, 0.08);
        cr.rectangle(x, 0, bar, height);
        cr.fill();
        cr.setSourceRGBA(...color, 1);
        cr.rectangle(x, height - filled, bar, filled);
        cr.fill();
    });
    cr.$dispose();
}

// Caption above the value, as in the macOS menu bar.
class PanelItem {
    constructor(caption, withTemperature) {
        this.actor = new St.BoxLayout({ vertical: true });
        this.actor.add_actor(new St.Label({ text: caption, style_class: 'system-status-caption' }));
        const values = new St.BoxLayout({ style_class: 'system-status-values' });
        this._value = new St.Label({ text: '–', style_class: 'system-status-value' });
        values.add_actor(this._value);
        if (withTemperature) {
            this.temperature = new St.Label({ text: '–', style_class: 'system-status-temperature' });
            values.add_actor(this.temperature);
        }
        this.actor.add_actor(values);
    }

    update(usage, usageLevel, temperature, temperatureLevel) {
        this._value.set_text(Metrics.formatPercent(usage));
        setLevel(this._value, usageLevel);
        if (!this.temperature) return;
        this.temperature.set_text(Metrics.formatTemperature(temperature));
        setLevel(this.temperature, temperatureLevel);
    }
}

// Menu block with a title, the current reading, the history and a line of notes.
class Section {
    constructor(title, history, color) {
        const scale = global.ui_scale;
        this.actor = new St.BoxLayout({ vertical: true, style_class: 'system-status-section' });
        const header = new St.BoxLayout();
        header.add(new St.Label({ text: title, style_class: 'system-status-title' }), { expand: true });
        this.reading = new St.Label({ style_class: 'system-status-reading' });
        header.add_actor(this.reading);
        this.actor.add_actor(header);
        this._chart = new St.DrawingArea({ height: 44 * scale });
        this._chart.connect('repaint', area => drawHistory(area, history, color));
        this.actor.add_actor(this._chart);
        this.note = new St.Label({ style_class: 'system-status-note' });
        this.actor.add_actor(this.note);
    }

    update(reading, note) {
        this.reading.set_text(reading);
        if (note !== null) this.note.set_text(note);
        this._chart.queue_repaint();
    }
}

class SystemStatusApplet extends Applet.Applet {
    constructor(metadata, orientation, panelHeight, instanceId) {
        super(orientation, panelHeight, instanceId);
        this.setAllowedLayout(Applet.AllowedLayout.HORIZONTAL);

        this._sampler = new Sampling.Sampler();
        Metrics.setLocale(GLib.getenv('LC_ALL') || GLib.getenv('LC_NUMERIC') || GLib.getenv('LANG'));
        this._hasGpu = false;   // known after the first readings
        this._history = { cpu: [], gpu: [], memory: [] };
        this._threads = [];
        this._pending = false;
        this._timer = 0;

        this.settings = new Settings.AppletSettings(this, UUID, instanceId);
        const choices = [['show-cpu', 'showCpu', _('CPU')], ['show-gpu', 'showGpu', _('GPU')],
            ['show-memory', 'showMemory', _('Memory')], ['show-temperatures', 'showTemperatures', _('Temperatures')]];
        choices.forEach(([key, property]) => this.settings.bind(key, property, () => this._applyChoices()));
        this.settings.bind('interval', 'interval', () => this._startTimer());
        this.settings.bind('warm', 'warm');
        this.settings.bind('hot', 'hot');

        this._buildPanel();
        this._buildMenu(orientation);

        const chooser = new PopupMenu.PopupSubMenuMenuItem(_('Show on panel'));
        this._switches = choices.map(([, property, label]) => {
            const item = new PopupMenu.PopupSwitchMenuItem(label, this[property]);
            item.connect('toggled', (source, state) => {
                this[property] = state;
                this._applyChoices();
            });
            chooser.menu.addMenuItem(item);
            return { property, item };
        });
        this._applet_context_menu.addMenuItem(chooser);

        this._applyChoices();
        this._sample();
        this._startTimer();
    }

    _buildPanel() {
        const box = new St.BoxLayout({ style_class: 'system-status-panel' });
        this._items = {
            cpu: new PanelItem(_('CPU'), true),
            gpu: new PanelItem(_('GPU'), true),
            memory: new PanelItem(_('RAM'), false)
        };
        Object.values(this._items).forEach(item => box.add_actor(item.actor));
        this._placeholder = new St.Label({ text: _('System'), style_class: 'system-status-value' });
        box.add(this._placeholder, { y_align: St.Align.MIDDLE, y_fill: false });
        this.actor.add(box, { y_align: St.Align.MIDDLE, y_fill: false });
    }

    _buildMenu(orientation) {
        const scale = global.ui_scale;
        this.menuManager = new PopupMenu.PopupMenuManager(this);
        this.menu = new Applet.AppletPopupMenu(this, orientation);
        this.menuManager.addMenu(this.menu);
        this.menu.connect('open-state-changed', (menu, open) => {
            if (open) this._sample();
        });

        const box = new St.BoxLayout({ vertical: true, style_class: 'system-status-menu' });
        this._sections = {
            cpu: new Section(_('CPU'), this._history.cpu, COLORS.cpu),
            gpu: new Section(_('GPU'), this._history.gpu, COLORS.gpu),
            memory: new Section(_('Memory'), this._history.memory, COLORS.memory)
        };
        this._threadArea = new St.DrawingArea({ height: 22 * scale });
        this._threadArea.connect('repaint', area => drawThreads(area, this._threads, COLORS.cpu));
        this._sections.cpu.actor.insert_child_below(this._threadArea, this._sections.cpu.note);
        Object.values(this._sections).forEach(section => box.add_actor(section.actor));

        this._sensorBox = new St.BoxLayout({ vertical: true, style_class: 'system-status-section' });
        this._sensorBox.add_actor(new St.Label({ text: _('Sensors'), style_class: 'system-status-title' }));
        this._sensorRows = new St.BoxLayout({ vertical: true, style_class: 'system-status-section' });
        this._sensorBox.add_actor(this._sensorRows);
        box.add_actor(this._sensorBox);
        this.menu.addActor(box);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const monitor = new PopupMenu.PopupMenuItem(_('Open System Monitor'));
        monitor.connect('activate', () => Util.spawn(['gnome-system-monitor']));
        this.menu.addMenuItem(monitor);
    }

    _applyChoices() {
        const visible = { cpu: this.showCpu, gpu: this.showGpu && this._hasGpu, memory: this.showMemory };
        for (const [name, item] of Object.entries(this._items)) {
            item.actor.visible = visible[name];
            if (item.temperature) item.temperature.visible = this.showTemperatures;
        }
        this._placeholder.visible = !Object.values(visible).some(Boolean);
        this._sections.gpu.actor.visible = this._hasGpu;
        this._switches.forEach(({ property, item }) => {
            item.setToggleState(this[property]);
            if (property === 'showGpu') item.actor.visible = this._hasGpu;
        });
    }

    _startTimer() {
        if (this._timer) GLib.source_remove(this._timer);
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, this.interval, () => {
            this._sample();
            return GLib.SOURCE_CONTINUE;
        });
    }

    async _sample() {
        if (this._pending) return;
        this._pending = true;
        try {
            const sample = await this._sampler.sample(this.menu.isOpen);
            if (!this._sampler.closed) this._render(sample);
        } catch (e) {
            if (!this._sampler.closed) global.logError(`${UUID}: reading failed`, e);
        } finally {
            this._pending = false;
        }
    }

    _render(sample) {
        const { cpu, gpu, memory } = sample;
        if (this._hasGpu !== (gpu !== null)) {
            this._hasGpu = gpu !== null;
            this._applyChoices();
        }
        const heat = value => Metrics.level(value, this.warm, this.hot);
        const record = (name, value) => {
            if (value === null) return;
            this._history[name].push(value);
            if (this._history[name].length > HISTORY_LENGTH) this._history[name].shift();
        };
        record('cpu', cpu.usage);
        this._threads = cpu.threads;
        this._items.cpu.update(cpu.usage, 'normal', cpu.temperature, heat(cpu.temperature));
        const lines = [`${_('CPU')}  ${Metrics.formatPercent(cpu.usage)}  ${Metrics.formatTemperature(cpu.temperature)}`];
        if (gpu) {
            record('gpu', gpu.usage);
            this._items.gpu.update(gpu.usage, 'normal', gpu.temperature, heat(gpu.temperature));
            lines.push(`${_('GPU')}  ${Metrics.formatPercent(gpu.usage)}  ${Metrics.formatTemperature(gpu.temperature)}`);
        }
        if (memory) {
            record('memory', memory.percent);
            this._items.memory.update(memory.percent, Metrics.level(memory.percent, MEMORY_WARM, MEMORY_HOT));
            lines.push(`${_('Memory')}  ${formatUsed(memory.used, memory.total)}`);
        }
        this.set_applet_tooltip(lines.join('\n'));
        if (this.menu.isOpen) this._renderMenu(sample);
    }

    _renderMenu({ cpu, gpu, memory, details }) {
        const reading = part => `${Metrics.formatPercent(part.usage)}   ${Metrics.formatTemperature(part.temperature)}`;
        // The first sample after opening may lack the details; the notes then keep their text.
        this._sections.cpu.update(reading(cpu), details
            ? _('Load %s · %d threads').format(details.load.map(Metrics.formatLoad).join('  '), cpu.threads.length) : null);
        this._threadArea.queue_repaint();
        if (gpu) {
            const notes = [];
            if (details && details.vramTotal) notes.push(_('VRAM %s').format(formatUsed(details.vramUsed, details.vramTotal)));
            if (details && details.power !== null) notes.push(`${Math.round(details.power)} W`);
            this._sections.gpu.update(reading(gpu), details ? notes.join(' · ') : null);
        }
        if (memory) {
            const swap = memory.swapUsed > 0 ? ' · ' + _('swap %s').format(formatUsed(memory.swapUsed, memory.swapTotal)) : '';
            this._sections.memory.update(Metrics.formatPercent(memory.percent), formatUsed(memory.used, memory.total) + swap);
        }
        if (details) this._renderSensors(details);
    }

    _renderSensors(details) {
        const rows = [];
        if (details.hotspot !== null) rows.push([_('GPU hotspot'), details.hotspot, true]);
        details.drives.forEach(drive => rows.push([drive.name, drive.temperature, true]));
        details.fans.forEach((speed, i) => rows.push([_('Fan %d').format(i + 1), speed, false]));
        this._sensorBox.visible = rows.length > 0;

        const names = rows.map(row => row[0]).join('\n');
        if (names !== this._sensorNames) {
            this._sensorNames = names;
            this._sensorRows.destroy_all_children();
            this._sensorValues = rows.map(([name]) => {
                const row = new St.BoxLayout();
                row.add(new St.Label({ text: name, style_class: 'system-status-note' }), { expand: true });
                const value = new St.Label();
                row.add_actor(value);
                this._sensorRows.add_actor(row);
                return value;
            });
        }
        rows.forEach(([, value, isTemperature], i) => {
            this._sensorValues[i].set_text(isTemperature ? Metrics.formatTemperature(value) : _('%d rpm').format(Math.round(value)));
            setLevel(this._sensorValues[i], isTemperature ? Metrics.level(value, this.warm, this.hot) : 'normal');
        });
    }

    on_applet_clicked() {
        this.menu.toggle();
    }

    on_applet_removed_from_panel() {
        if (this._timer) GLib.source_remove(this._timer);
        this._timer = 0;
        this._sampler.close();
        this.settings.finalize();
        this.menu.destroy();
    }
}

function main(metadata, orientation, panelHeight, instanceId) {
    return new SystemStatusApplet(metadata, orientation, panelHeight, instanceId);
}
