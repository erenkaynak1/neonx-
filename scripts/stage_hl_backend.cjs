const fs=require('node:fs'),path=require('node:path');
const src=path.resolve(__dirname,'../side-games/higher-lower');
const dest=path.resolve(__dirname,'../backend/hl-assets');
fs.mkdirSync(dest,{recursive:true});
for(const file of ['hl-rules.js','data/players.json','data/meta.json'])
  fs.copyFileSync(path.join(src,file),path.join(dest,path.basename(file)));
