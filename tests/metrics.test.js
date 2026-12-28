const test = require('node:test');
const assert = require('node:assert');
const M = require('./load')('system-status@hebert', 'metrics');

test('computes CPU usage between readings', () => {
    const before = M.parseCpuTimes('cpu  100 0 0 900 0 0 0 0 0 0\ncpu0 100 0 0 900 0 0 0 0 0 0\nintr 5');
    const after = M.parseCpuTimes('cpu  150 0 0 940 10 0 0 0 50 0\ncpu0 100 0 0 1000 0 0 0 0 0 0\nintr 5');
    assert.deepEqual(M.cpuUsage(before, after), [50, 0]);
    assert.equal(M.cpuUsage(null, after), null);
    assert.equal(M.cpuUsage(before.slice(1), after), null);
    assert.deepEqual(M.cpuUsage(after, after), [0, 0]);
});
test('uses available memory, not free memory', () => {
    const memory = M.parseMemory('MemTotal: 1000 kB\nMemFree: 100 kB\nMemAvailable: 750 kB\nSwapTotal: 50 kB\nSwapFree: 40 kB\n');
    assert.equal(memory.percent, 25);
    assert.equal(memory.swapUsed, 10240);
    assert.equal(M.parseMemory(''), null);
});
test('rejects disconnected sensors', () => {
    assert.equal(M.parseTemperature('41000\n'), 41);
    for (const text of ['0', '-123000', '', null]) assert.equal(M.parseTemperature(text), null);
});
test('formats readings', () => {
    assert.equal(M.formatPercent(9.6), '10%');
    assert.equal(M.formatPercent(null), '–');
    assert.equal(M.formatTemperature(41.4), '41°');
    assert.equal(M.formatGigabytes(4077580288), '3.8');
    M.setLocale('pt_BR.UTF-8');
    assert.equal(M.formatGigabytes(4077580288), '3,8');
    assert.deepEqual([79, 80, 95, null].map(v => M.level(v, 80, 95)), ['normal', 'warm', 'hot', 'normal']);
});
