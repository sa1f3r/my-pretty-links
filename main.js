const obsidian = require('obsidian');

module.exports = class MyPrettyLinksPlugin extends obsidian.Plugin {
    async onload() {
        console.log('My Pretty Links: loaded');
    }

    onunload() {}
};
