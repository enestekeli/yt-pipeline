// Default is read-only. Offline scratch deletion is explicit and never deletes CapCut media.
const os=require("node:os"),path=require("node:path");
const {inventory,sweep,offlineScratch}=require("../ffmpeg-helper/storage-manager.js");
const args=process.argv.slice(2);
const root=path.resolve(process.env.YUKLEME_DIR||(process.platform==="win32"?"C:\\ytp":path.join(os.tmpdir(),"yt-pipeline")));
const apply=args.includes("--apply-offline-scratch");
if(apply&&!args.includes("--all-helpers-stopped")){console.error("Stop all helpers and ensure no jobs use scratch files; then explicitly pass --all-helpers-stopped.");process.exit(2);}
console.log(JSON.stringify({root,inventory:inventory(root),abandonedWrites:sweep(root,{dryRun:true}),offlineScratch:offlineScratch(root,{apply})},null,2));
