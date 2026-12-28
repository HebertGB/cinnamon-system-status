// Parsing of kernel files and formatting. No Cinnamon imports, so it can be tested with Node.

var numberLocale = 'en-US';

// Returns [{ busy, total }] in jiffies: the first entry is the whole CPU, the others are the threads.
function parseCpuTimes(text) {
    return text.split('\n').filter(line => /^cpu/.test(line)).map(line => {
        // user nice system idle iowait irq softirq steal; guest time is already part of user.
        const fields = line.trim().split(/\s+/).slice(1, 9).map(Number);
        const total = fields.reduce((sum, value) => sum + value, 0);
        return { busy: total - fields[3] - (fields[4] || 0), total };
    });
}

// Usage percentage of each entry between two readings; null without a valid previous reading.
function cpuUsage(previous, current) {
    if (!previous || previous.length !== current.length) return null;
    return current.map((entry, i) => {
        const total = entry.total - previous[i].total;
        return total > 0 ? clamp((entry.busy - previous[i].busy) / total * 100) : 0;
    });
}

// Sizes in bytes.
function parseMemory(text) {
    const value = name => {
        const match = text.match(new RegExp(`^${name}:\\s+(\\d+) kB`, 'm'));
        return match ? parseInt(match[1]) * 1024 : 0;
    };
    const total = value('MemTotal');
    if (!total) return null;
    const used = total - value('MemAvailable');
    const swapTotal = value('SwapTotal');
    return { total, used, percent: clamp(used / total * 100), swapTotal, swapUsed: swapTotal - value('SwapFree') };
}

function parseNumber(text, divisor) {
    const value = text === null || text === undefined ? NaN : parseFloat(text);
    return Number.isFinite(value) ? value / (divisor || 1) : null;
}

// Sensors that are not connected report zero or absurd values.
function parseTemperature(text) {
    const value = parseNumber(text, 1000);
    return value !== null && value > 0 && value < 150 ? value : null;
}

function clamp(value) {
    return Math.max(0, Math.min(100, value));
}

function formatPercent(value) {
    return value === null || value === undefined ? '–' : `${Math.round(value)}%`;
}

function formatTemperature(value) {
    return value === null || value === undefined ? '–' : `${Math.round(value)}°`;
}

// Turns a POSIX locale such as "pt_BR.UTF-8" into a language tag; numbers follow it.
function setLocale(name) {
    const tag = (name || '').split(/[.@]/)[0].replace('_', '-');
    try {
        numberLocale = Intl.getCanonicalLocales(tag)[0] || 'en-US';
    } catch (e) {
        numberLocale = 'en-US';
    }
}

function formatGigabytes(bytes) {
    return (bytes / 1073741824).toLocaleString(numberLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatLoad(value) {
    return value.toLocaleString(numberLocale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function level(value, warm, hot) {
    if (value === null || value === undefined) return 'normal';
    return value >= hot ? 'hot' : value >= warm ? 'warm' : 'normal';
}
