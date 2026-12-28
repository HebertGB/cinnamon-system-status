// Asynchronous readings from /proc and /sys. Some drivers take milliseconds to answer, so nothing here
// blocks the desktop.
const Cinnamon = imports.gi.Cinnamon;
const Gio = imports.gi.Gio;
const FileUtils = imports.misc.fileUtils;
// Cinnamon 6.8 and later have getCurrentExtension(); earlier versions only have require().
const Extension = imports.ui.extension;
const Me = Extension.getCurrentExtension ? Extension.getCurrentExtension() : null;
const Metrics = Me ? Me.imports.metrics : require('./metrics');

const REDISCOVER_AFTER = 15;   // readings without a sensor that existed before (numbers change after a driver reload)
const HWMON = '/sys/class/hwmon';
const CPU_DRIVERS = ['coretemp', 'k10temp', 'zenpower'];   // temp1 is the whole package in all of them
const MAX_FANS = 8;

// Resolves to null when the file cannot be read.
function read(path) {
    return new Promise(resolve => {
        if (path) Cinnamon.get_file_contents_utf8(path, resolve);
        else resolve(null);
    });
}

function readAll(paths) {
    return Promise.all(paths.map(read));
}

var Sampler = class Sampler {
    constructor() {
        this._closed = false;
        this._previousCpu = null;
        this._missing = 0;
        this._sensors = { cpu: null, gpu: null, drives: [], fans: [] };
        this._findSensors();
    }

    _findSensors() {
        FileUtils.listDirAsync(Gio.File.new_for_path(HWMON), files => this._discover(files.map(file => file.get_name())));
    }

    // hwmon numbers change between boots, so sensors are found by driver name.
    async _discover(names) {
        const sensors = { cpu: null, gpu: null, drives: [], fans: [] };
        names.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
        for (const name of names) {
            const dir = `${HWMON}/${name}`;
            const driver = ((await read(`${dir}/name`)) || '').trim();
            if (CPU_DRIVERS.includes(driver)) {
                sensors.cpu = sensors.cpu || `${dir}/temp1_input`;
            } else if (driver === 'amdgpu') {
                // Integrated and dedicated GPUs may coexist: keep the one with more memory.
                const [busy, memory] = await readAll([`${dir}/device/gpu_busy_percent`, `${dir}/device/mem_info_vram_total`]);
                const size = Metrics.parseNumber(memory) || 0;
                if (busy !== null && (!sensors.gpu || size > sensors.gpu.size)) sensors.gpu = { dir, size };
            } else if (driver === 'nvme') {
                const model = await read(`${dir}/device/model`);
                sensors.drives.push({ name: (model || 'SSD').trim(), path: `${dir}/temp1_input` });
            } else {
                const paths = Array.from({ length: MAX_FANS }, (_, i) => `${dir}/fan${i + 1}_input`);
                const speeds = await readAll(paths);
                sensors.fans.push(...paths.filter((path, i) => speeds[i] !== null));
            }
        }
        this._sensors = sensors;
    }

    get closed() {
        return this._closed;
    }

    async sample(details) {
        const { cpu, gpu } = this._sensors;
        const [stat, memory, cpuTemperature, gpuBusy, gpuTemperature] = await readAll([
            '/proc/stat', '/proc/meminfo', cpu, gpu && `${gpu.dir}/device/gpu_busy_percent`, gpu && `${gpu.dir}/temp1_input`
        ]);

        const times = stat ? Metrics.parseCpuTimes(stat) : [];
        const usage = Metrics.cpuUsage(this._previousCpu, times);
        this._previousCpu = times;
        const sample = {
            cpu: { usage: usage ? usage[0] : null, threads: usage ? usage.slice(1) : [], temperature: Metrics.parseTemperature(cpuTemperature) },
            gpu: gpu ? { usage: Metrics.parseNumber(gpuBusy), temperature: Metrics.parseTemperature(gpuTemperature) } : null,
            memory: memory ? Metrics.parseMemory(memory) : null
        };
        if (details) sample.details = await this._details();

        const missing = (cpu && cpuTemperature === null) || (gpu && gpuBusy === null);
        this._missing = missing ? this._missing + 1 : 0;
        if (this._missing >= REDISCOVER_AFTER && !this.closed) {
            this._missing = 0;
            this._findSensors();
        }
        return sample;
    }

    async _details() {
        const { gpu, drives, fans } = this._sensors;
        const [[load, vramUsed, vramTotal, power, hotspot], driveTexts, fanTexts] = await Promise.all([
            readAll(['/proc/loadavg'].concat(gpu ? [`${gpu.dir}/device/mem_info_vram_used`,
                `${gpu.dir}/device/mem_info_vram_total`, `${gpu.dir}/power1_average`, `${gpu.dir}/temp2_input`] : [])),
            readAll(drives.map(drive => drive.path)),
            readAll(fans)
        ]);
        return {
            load: load ? load.split(' ').slice(0, 3).map(Number) : [],
            vramUsed: Metrics.parseNumber(vramUsed),
            vramTotal: Metrics.parseNumber(vramTotal),
            power: Metrics.parseNumber(power, 1000000),
            hotspot: Metrics.parseTemperature(hotspot),
            drives: drives.map((drive, i) => ({ name: drive.name, temperature: Metrics.parseTemperature(driveTexts[i]) })),
            fans: fanTexts.map(text => Metrics.parseNumber(text)).filter(speed => speed > 0)
        };
    }

    close() {
        this._closed = true;
    }
};
