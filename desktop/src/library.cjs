const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');

// Session-only directory handle. Never follow links or traverse subdirectories.
module.exports = function library() {
  let folder, entries = new Map();
  return {
    async select(dir) {
      entries.clear();
      folder = dir ? await fs.realpath(dir) : null;
      if (!folder) return null;
      const files = await fs.readdir(folder,{withFileTypes:true});
      for (const file of files) {
        if (file.isFile() && !file.name.startsWith('.') && /\.(md|txt|csv|json)$/i.test(file.name))
          entries.set(file.name, path.join(folder,file.name));
      }
      return {name:path.basename(folder),files:[...entries.keys()]};
    },
    async read(name) {
      const file = entries.get(name);
      if (!file || await fs.realpath(file) !== file) throw new Error('请重新选择目录');
      const handle = await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > 48000 || stat.nlink !== 1) throw new Error('只支持 48 KB 以内的独立文本文件');
        const buffer = Buffer.alloc(48001);
        const {bytesRead} = await handle.read(buffer);
        if (bytesRead !== stat.size) throw new Error('文件有变化，请重试');
        const text = new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,bytesRead));
        if (text.includes('\0')) throw new Error('请使用普通文本');
        return text;
      } finally { await handle.close(); }
    }
  };
};
