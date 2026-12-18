// SPDX-License-Identifier: AGPL-3.0-only
// Exercise the actual setup flow with in-memory Windows files and subprocesses.
const fs = require("node:fs");
const vm = require("node:vm");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const {join} = require("node:path").win32;
const src = fs.readFileSync(__dirname+"/../src/bootstrap.js","utf8");
const lock = fs.readFileSync(__dirname+"/../src/windows-312.lock","utf8");
const start = src.indexOf("const runtimeBuild =");
const end = src.indexOf("async function showPanel(");
assert(start>0 && end>start);
const managed = "C:\\本地 环境\\PaperLingo";
const pointer = join(managed,"active-312.txt");
const legacy = join(managed,"python312");
const legacyExe = join(legacy,"Scripts","python.exe");
const tar = "C:\\Windows\\System32\\tar.exe";
const win = {crypto:crypto.webcrypto};
const files = new Map([[tar,true]]);
const steps = [];
let failAt, badDownload, cancelAt, state;
const sandbox = {
    Services:{env:{get:()=>"C:\\Windows"}}, PathUtils:{join}, base:"",
    packaged:async file=>{
        assert(["windows-312.lock","warmup.py"].includes(file));
        return file==="windows-312.lock" ? lock : "warmup";
    },
    exists:async path=>files.has(path),
    IOUtils:{
        readUTF8:async p=>files.get(p),
        writeUTF8:async (p,text)=>files.set(p,text),
        makeDirectory:async p=>files.set(p,true),
        write:async (p,data)=>files.set(p,data),
        async remove(p){ for(const name of files.keys()) if(name===p || name.startsWith(p+"\\")) files.delete(name); }
    },
    XMLHttpRequest: class {
        open(method,url) {
            assert.equal(method,"GET");
            assert.match(url,/^https:\/\/github.com\/astral-sh\/python-build-standalone\/releases\/download\//);
            this.responseURL=url;
        }
        send() {
            this.status=200;
            this.response=Buffer.from(badDownload?"bad":"tar");
            this.onload();
        }
    },
    Subprocess:{async call(opts) {
        steps.push(opts);
        const index=steps.length;
        if (index===1) {
            assert.equal(opts.command,tar);
            assert(files.has(join(opts.workdir,"python.tar.gz")));
            files.set(join(opts.workdir,"python","python.exe"),true);
        } else {
            assert.equal(opts.command,join(opts.workdir,"python","python.exe"));
            assert.equal(opts.arguments[0],"-I");
            assert.equal(opts.environment.PIP_CONFIG_FILE,"nul");
        }
        if (index===cancelAt) state.cancelled=true;
        const pipe={readString:async()=>""};
        return {stdout:pipe, stderr:pipe, stdin:{close:async()=>{}},kill:()=>{},
            wait:async()=>({exitCode:index===failAt?1:0})};
    }},
    Zotero:{Promise:{delay:async()=>{}}}
};
vm.runInNewContext(src.slice(start,end)+"\nthis.build = runtimeBuild;",sandbox);
assert.match(sandbox.build.digest,/^[a-f0-9]{64}$/);
assert(sandbox.build.size>10000000);
sandbox.build.size=3;
sandbox.build.digest=crypto.createHash("sha256").update("tar").digest("hex");

async function run(fail, cancel) {
    steps.length=0;
    failAt=fail;
    cancelAt=cancel;
    state={};
    return sandbox.preparePython(win,state,managed,()=>{});
}
(async()=>{
    assert.equal(await sandbox.findPython(managed),"");
    files.set(pointer,"..\\other");
    files.set(join(managed,"..\\other","python","python.exe"),true);
    assert.equal(await sandbox.findPython(managed),"");
    for (const p of [legacyExe,join(legacy,"pyvenv.cfg"),join(legacy,"paperlingo.ready")]) files.set(p,true);
    assert.equal(await sandbox.findPython(managed),legacyExe);
    badDownload=true;
    await assert.rejects(run(),/校验失败/);
    assert.equal(steps.length,0);
    badDownload=false;
    const active=await run();
    assert.equal(await sandbox.findPython(managed),active);
    assert.equal(steps.length,5);
    for (const flag of ["--require-hashes","--isolated","--no-index","--no-deps","--only-binary=:all:"])
        assert(steps[1].arguments.includes(flag));
    assert(steps[2].arguments.includes("check"));
    assert(steps[4].arguments.includes("warmup.py"));
    const previous=new Map(files);
    for (const index of [1,2,3,4,5]) {
        await assert.rejects(run(index),/退出码/);
        assert.deepEqual(files,previous);
        await assert.rejects(run(null,index),/取消/);
        assert.deepEqual(files,previous);
    }
    assert.equal(await sandbox.findPython(managed),active);
    console.log("Runtime setup, integrity, rollback and cancellation checks passed");
})().catch(e=>{console.error(e);process.exitCode=1;});
