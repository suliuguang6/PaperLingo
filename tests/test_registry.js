// SPDX-License-Identifier: AGPL-3.0-only
// Run with node tests/test_registry.js. Evaluate only the standalone registry functions.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const src = fs.readFileSync(__dirname+"/../src/bootstrap.js","utf8");
const begin = src.indexOf("const registryKey");
const end = src.indexOf("async function chooseFiles");
assert(begin>0 && end>begin);
let saved="";
const context={
    Services:{prefs:{getStringPref:()=>saved,setStringPref:(_,value)=>{saved=value;}}},
    IOUtils:{stat:async()=>({type:"regular"}), read:async(_,options)=>{
        assert.equal(options.maxBytes,24);
        return Buffer.from("GGUF"+"0".repeat(20));
    }}
};
vm.runInNewContext(src.slice(begin,end),context);
(async()=>{
    const {loadModels,storeModels,normalizePath,uniqueName,validPath,pathKey,checkModel}=context;
    assert.equal(normalizePath('"E:/本地 模型/翻译.gguf"'),"E:\\本地 模型\\翻译.gguf");
    assert.equal(pathKey("C:/ABC.GGUF"),pathKey("c:\\abc.gguf"));
    assert.equal(validPath("\\\\host\\share\\model.gguf"),false);
    assert.equal(validPath("http://host/model.gguf"),false);
    await checkModel("E:\\本地 模型\\翻译.gguf");
    await assert.rejects(checkModel("C:\\file.txt"));
    await assert.rejects(checkModel("C:\\a-00002-of-00003.gguf"));
    assert.equal((await loadModels(false)).length,0);
    let presets=await loadModels(true);
    assert.equal(presets.length,2);
    assert.equal(uniqueName(presets,"混元 7B"),"混元 7B (2)");
    storeModels([]);
    assert.equal((await loadModels(true)).length,0);
    storeModels([{id:"gguf-12",name:"中译英",path:"E:\\model.gguf",device:"cpu"}]);
    assert.equal((await loadModels())[0].device,"cpu");
    saved="bad JSON";
    await assert.rejects(loadModels());
    assert.equal(saved,"bad JSON");
    console.log("Registry checks passed");
})().catch(error=>{console.error(error);process.exitCode=1;});

// Exercise the same clock and selection code used by the Zotero panel.
const queueContext = {
    IOUtils:{exists:async path=>!!path},
    PathUtils:{filename:path=>path},
    Zotero:{Libraries:{get:()=>({editable:true,filesEditable:true})},
        Items:{get:()=>({getField:()=>"Title"})}}
};
vm.runInNewContext(src.slice(src.indexOf("async function selectedPDF("),
    src.indexOf("async function addTranslation("))+"\nthis.Clock = PaperClock;",queueContext);
(async()=>{
    let now=0;
    const timer = new queueContext.Clock(()=>now);
    assert.equal(timer.remaining(),"估算中");
    timer.update(2);
    now=10000;
    timer.update(3);
    now=15000;
    timer.update(51);
    assert.equal(timer.remaining(),"约 00:05");
    timer.pause();
    now+=75000;
    timer.update(12);
    assert.equal(timer.percent,51);
    assert.equal(timer.elapsed(),15);
    timer.resume();
    now+=2000;
    assert.equal(timer.elapsed(),17);
    assert.equal(queueContext.clockText(3702),"01:01:42");
    const pdf = {id:3, libraryID:1, parentID:1,isPDFAttachment:()=>true,isRegularItem:()=>false,
        getField:()=>"PDF",getFilePathAsync:async()=>"1.pdf"};
    const paper = {isRegularItem:()=>true,getBestAttachments:async()=>[
        {...pdf,id:4,getField:()=>"PaperLingo 译文 · MT3"}, pdf]};
    const missing = {...pdf,id:5,getFilePathAsync:async()=>null};
    const win=items=>({ZoteroPane:{getSelectedItems:()=>items}});
    const list=await queueContext.selectedPapers(win([paper,pdf,missing]));
    assert.equal(list.length,2);
    assert.equal(list[0].item,pdf);
    assert.equal(list[0].label,"Title");
    assert.match(list[1].skip,/下载/);
    await assert.rejects(queueContext.selectedPapers(win([])));
    console.log("Queue selection and progress checks passed");
})().catch(error=>{console.error(error);process.exitCode=1;});
