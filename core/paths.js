const path = require('node:path');
const root = path.join(__dirname, '..');
const dataFile = name => path.join(process.env.BOT_DATA_DIR || path.join(root, 'data'), name);
module.exports = { root, dataFile };
