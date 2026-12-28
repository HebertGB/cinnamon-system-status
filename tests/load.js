// Loads an applet module the way Cinnamon does: its top-level var and function declarations are the exports.
const fs = require('node:fs');
const path = require('node:path');

module.exports = (uuid, name) => {
    const source = fs.readFileSync(path.join(__dirname, '..', uuid, 'files', uuid, `${name}.js`), 'utf8');
    const names = [...source.matchAll(/^(?:var|function) (\w+)/gm)].map(match => match[1]);
    return new Function(`${source}\nreturn { ${names.join(', ')} };`)();
};
