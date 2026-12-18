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
