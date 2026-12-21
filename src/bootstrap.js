// SPDX-License-Identifier: AGPL-3.0-only
/* PaperLingo for Zotero 10 */
const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
const NS = "http://www.w3.org/1999/xhtml";
const PREFIX = "paperlingo.";
let base, current;
const menus = [];

function packaged(uri) {
    return new Promise((resolve,reject) => {
        const request = new XMLHttpRequest();
        request.open("GET",uri,true);
        request.overrideMimeType("text/plain;charset=UTF-8");
        request.onload = () => resolve(request.responseText);
        request.onerror = () => reject(Error("无法读取插件文件。"));
        request.send();
    });
}
function install() {}
function uninstall() {}
function startup({ id, rootURI }) {
    base = rootURI;
    for (const [key, target] of [["item","main/library/item"], ["tools","main/menubar/tools"]]) {
        const handle = Zotero.MenuManager.registerMenu({
            menuID: "paperlingo-" + key, pluginID: id, target,
            menus: [{
                menuType: "menuitem", icon: base + "book.svg",
                onShowing(_e, ctx) {
                    ctx.menuElem.setAttribute("label", (current?.running || current?.panel.classList.contains("minimized")) ? "PaperLingo 查看翻译队列…" : key==="tools" ? "PaperLingo 设置…" : "PaperLingo 论文翻译…");
                },
                onCommand(e) {
                    const win = e.target.ownerDocument.defaultView;
                    showPanel(win,key==="tools").catch(err => Services.prompt.alert(win, "PaperLingo 论文翻译", err.message));
                }
            }]
        });
        if (handle) menus.push(handle);
    }
}

function shutdown() {
    for (let handle of menus.splice(0)) Zotero.MenuManager.unregisterMenu(handle);
    current?.dispose();
}

async function selectedPDF(item) {
    if (item.isRegularItem()) {
        const list = await item.getBestAttachments();
        item = list.find(a => a.isPDFAttachment()
            && !/^(GPT|混元 1\.8B|混元 7B|PaperLingo) 译文/.test(a.getField("title")));
    }
    if (!item?.isPDFAttachment()) throw Error("未找到原文 PDF");
    const lib = Zotero.Libraries.get(item.libraryID);
    if (!lib.editable || !lib.filesEditable) throw Error("文库不允许添加附件");
    const file = await item.getFilePathAsync();
    if (!file || !(await IOUtils.exists(file))) throw Error("PDF 尚未下载");
    const title = item.parentID ? Zotero.Items.get(item.parentID)?.getField("title") : "";
    const name = PathUtils.filename(file);
    return {item, file, name, label:title || name};
}

async function selectedPapers(win) {
    const entries = [], seen = new Set();
    for (const item of win.ZoteroPane.getSelectedItems()) {
        try {
            const entry = await selectedPDF(item);
            if (!seen.has(entry.item.id)) entries.push(entry);
            seen.add(entry.item.id);
        } catch (e) {
            entries.push({name:item.getField("title") || "未命名条目", skip:e.message});
        }
    }
    if (!seen.size) throw Error(entries[0]?.skip || "请选中论文或 PDF 附件。");
    return entries;
}

function clockText(seconds) {
    const total = Math.max(0,Math.round(seconds));
    const pair = n => String(n).padStart(2,"0");
    return (total>=3600 ? pair(Math.floor(total/3600))+":" : "") +
        pair(Math.floor(total/60)%60)+":"+pair(total%60);
}

class PaperClock {
    constructor(now) {
        this.now = now;
        this.began = now();
        this.pausedAt = null;
        this.percent = 0;
        this.analysisAt = null;
    }
    elapsed() { return ((this.pausedAt ?? this.now()) - this.began)/1000; }
    pause() { this.pausedAt ??= this.now(); }
    resume() {
        if (this.pausedAt !== null) this.began += this.now()-this.pausedAt;
        this.pausedAt = null;
    }
    update(value) {
        if (!Number.isFinite(value)) return;
        if (this.analysisAt===null && value>2) this.analysisAt = this.elapsed();
        this.percent = Math.max(this.percent, Math.min(100,Math.floor(value)));
    }
    remaining() {
        const p = this.percent;
        const seconds = this.elapsed() - this.analysisAt;
        if (p>=98) return "即将完成";
        if (this.analysisAt===null || p<10 || seconds<2) return "估算中";
        return "约 " + clockText(Math.max(1,seconds*(100-p)/(p-2)));
    }
}

async function addTranslation(entry, file, job, layout) {
    const {item} = entry;
    const {model, pages} = job;
    const suffix = (job.lang === "zh" ? "中文" : "英文") + layout + (pages ? " · p." + pages : "");
    const options = {
        file, libraryID:item.libraryID, contentType:"application/pdf",
        title:(model ? "PaperLingo 译文 · " + model.name : "GPT 译文") + " · " + suffix + " · " + entry.name.replace(/\.pdf$/i,""),
        fileBaseName:(model ? model.id.slice(0,13) : "GPT") + "-" + job.lang + "-" + job.layout + (pages ? "-p" + pages : "") + "-" + item.key
    };
    if (item.parentID) options.parentItemID = item.parentID;
    else options.collections = item.getCollections();
    return Zotero.Attachments.importFromFile(options);
}

async function invoke(state, job, python, dir, onProgress, onFile=null) {
    if (!validPath(python) || !/\\python\.exe$/i.test(python) || !PathUtils.isAbsolute(python) || !(await IOUtils.exists(python))) {
        throw Error("请指定本机 python.exe，展开“运行环境”检查路径。");
    }
    const script = await packaged(base + (job.install ? "provision.py" : "worker.py"));
    const home = PathUtils.parent(python);
    const path = [home, PathUtils.join(home, "Library", "bin"), PathUtils.join(home,"Scripts"),
        Services.env.get("PATH")].join(";");
    if (state.cancelled) throw Error("已取消");
    const proc = state.proc = await Subprocess.call({
        command: python, arguments: ["-I", "-B", "-X", "utf8", "-c",
            "import sys,json;exec(json.loads(sys.stdin.buffer.readline()))"],
        workdir: dir, stderr: "pipe", environmentAppend: true,
        environment: {PATH:path, TEMP:dir, TMP:dir, OPENAI_API_KEY:null, CODEX_API_KEY:null}
    });
    // A Windows GUI parent may not have a valid stderr handle. Always supply
    // a real pipe and drain it concurrently, without saving any paper text.
    const drain = (async () => {
        try { while ((await proc.stderr.read()).byteLength) {} }
        catch { /* A cancelled process may close the pipe mid-read. */ }
    })();
    let done, buffer = "";
    try {
        if (state.cancelled) throw Error("已取消");
        await proc.stdin.write(JSON.stringify(script) + "\n" + JSON.stringify(job) + "\n");
        if (!onFile) await proc.stdin.close();
        while (true) {
            const chunk = await proc.stdout.readString();
            if (!chunk) break;
            buffer += chunk;
            let lines = buffer.split("\n");
            buffer = lines.pop();
            for (let line of lines) {
                if (!line.startsWith("{")) continue;
                let event;
                try { event = JSON.parse(line); } catch { continue; }
                if (event.error) throw Error(event.error);
                if (onFile && Number.isInteger(event.fileDone)) {
                    const slot = await onFile(event);
                    if (state.cancelled) throw Error("已取消");
                    await proc.stdin.write(JSON.stringify(slot)+"\n");
                    if (slot===null) await proc.stdin.close();
                }
                if (event.done) done = event;
                if (event.label) onProgress(event);
            }
        }
        const {exitCode} = await proc.wait();
        if (exitCode || !done) throw Error("本地引擎提前退出，请检查 Python 环境和 BabelDOC 依赖。");
        return done;
    } finally {
        if (!done) proc.kill(0);
        await proc.wait();
        await drain;
        state.proc = null;
    }
}

function duration(seconds) {
    if (seconds < 59.95) return (seconds < 0.1 ? "<0.1" : seconds.toFixed(1)) + " 秒";
    const total = Math.round(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    return (hours ? hours + " 时 " : "") + minutes + " 分 " + total % 60 + " 秒";
}

// Local preferences only. Never load executable paths from an attachment or model metadata.
const registryKey = "extensions.zotero.paperlingo.modelsV1";
const setting = key => "extensions.zotero.paperlingo." + key;
const devices = {auto:"自动分配",cpu:"仅 CPU",gpu:"优先 GPU"};
function validPath(path) {
    return typeof path === "string" && /^[a-z]:\\[^:*?"<>|\x00-\x1f]+$/i.test(path);
}
function normalizePath(value) {
    return value.trim().replace(/^"(.*)"$/, "$1").replace(/\//g, "\\");
}
function pathKey(path) {
    return normalizePath(path).toLowerCase();
}
async function exists(path) {
    try { return validPath(path) && (await IOUtils.stat(path)).type === "regular"; }
    catch { return false; }
}
async function checkModel(path) {
    if (!validPath(path) || !/\.gguf$/i.test(path)) throw Error("请选择本地磁盘上的 .gguf 文件。");
    if (!await exists(path)) throw Error("找不到模型文件，请检查路径或重新添加。");
    let header;
    try { header = await IOUtils.read(path,{maxBytes:24}); }
    catch { throw Error("无法读取模型，请检查文件访问权限。"); }
    if (header.length < 24 || String.fromCharCode(...header.slice(0,4)) !== "GGUF") {
        throw Error("文件头无效，请选择完整的 GGUF 模型。");
    }
    if (/-\d{5}-of-\d{5}\.gguf$/i.test(path) && !/-00001-of-/i.test(path)) {
        throw Error("请只选择分片模型的第一片，并将所有分片放在同一目录。");
    }
}
function uniqueName(models, name) {
    const stem = name.trim().slice(0,48) || "本地模型";
    let candidate = stem;
    for (let i=2; models.some(m => m.name.toLowerCase() === candidate.toLowerCase()); i++) {
        candidate = stem.slice(0,40) + " (" + i + ")";
    }
    return candidate;
}
function storeModels(models) {
    Services.prefs.setStringPref(registryKey,JSON.stringify(models));
}
async function loadModels(upgrading) {
    const raw = Services.prefs.getStringPref(registryKey,"");
    if (raw) {
        let items;
        try { items = JSON.parse(raw); } catch {}
        if (!Array.isArray(items) || items.some(m => !m || typeof m.id!=="string" ||
            !/^(hy18|hy7|gguf-[a-f0-9-]+)$/.test(m.id) || !validPath(m.path) ||
            typeof m.name!=="string" || !m.name.trim() || !Object.hasOwn(devices,m.device))) {
            throw Error("无法读取模型列表，请检查 Zotero 高级设置中的 paperlingo.modelsV1。");
        }
        return items;
    }
    // Detect the original installation once. A saved empty list is intentional.
    if (!upgrading) return [];
    const legacy = [
        {id:"hy18", name:"混元 1.8B", path:"D:\\PaperLingo\\models\\Hy-MT2-1.8B-Q8_0.gguf",device:"auto"},
        {id:"hy7", name:"混元 7B", path:"D:\\PaperLingo\\models\\Hy-MT2-7B-Q4_K_M.gguf",device:"auto"}
    ];
    const found = [];
    for (const entry of legacy) if (await exists(entry.path)) found.push(entry);
    storeModels(found);
    return found;
}
async function chooseFiles(win, title, pattern, multiple=false) {
    const {FilePicker} = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    const picker = new FilePicker();
    picker.init(win,title,multiple ? picker.modeOpenMultiple : picker.modeOpen);
    picker.appendFilter(title,pattern);
    if (await picker.show() !== picker.returnOK) return [];
    return multiple ? picker.files : [picker.file];
}


// Portable Python is downloaded only after an explicit click. Keep the final
// install path stable: pip's Windows launchers embed the absolute interpreter.
const runtimeBuild = {
    url: "https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.12.16%2B20261215-x86_64-pc-windows-msvc-install_only_stripped.tar.gz",
    size: 22404750,
    digest: "51ce1061f62891598a63d3adefd55d4e6381ac82f2d2dbc7fe352511789831da"
};

async function findPython(managed) {
    if (!managed) return "";
    try {
        const folder = await IOUtils.readUTF8(PathUtils.join(managed,"active-312.txt"),{maxBytes:100});
        if (/^runtime-312-[a-f0-9-]{36}$/.test(folder)) {
            const exe = PathUtils.join(managed,folder,"python","python.exe");
            if (await exists(exe)) return exe;
        }
    } catch { /* First installation or no active runtime. */ }
    const env = PathUtils.join(managed,"python312");
    const exe = PathUtils.join(env,"Scripts","python.exe");
    return await exists(PathUtils.join(env,"paperlingo.ready")) &&
        await exists(PathUtils.join(env,"pyvenv.cfg")) && await exists(exe) ? exe : "";
}

function stillInstalling(state) {
    if (state.cancelled) throw Error("已取消配置。");
}

async function downloadRuntime(win,state,report) {
    for (let attempt=1;attempt<=3;attempt++) {
        stillInstalling(state);
        const label = "1/4  下载独立 Python" + (attempt>1 ? " · 重试 "+(attempt-1)+"/2" : "");
        report(label);
        const request = state.request = new XMLHttpRequest({mozAnon:true});
        let data;
        try {
            data = await new Promise((resolve,reject) => {
                const fail = () => reject(Error("无法从 GitHub 下载 Python。请检查网络后重试。"));
                request.open("GET",runtimeBuild.url,true);
                request.responseType="arraybuffer";
                request.timeout=240000;
                request.onprogress = e => {
                    if (e.loaded>runtimeBuild.size) request.abort();
                    else report(label+" · "+(e.loaded/1e6).toFixed(1)+" / 22.4 MB",e.loaded/runtimeBuild.size*24);
                };
                request.onload = () => request.status===200 && request.responseURL.startsWith("https://")
                    ? resolve(request.response) : fail();
                request.onerror = request.ontimeout = request.onabort = fail;
                request.send();
            });
        } catch (err) {
            if (attempt===3 || state.cancelled) throw err;
            await Zotero.Promise.delay(attempt*1000);
            continue;
        } finally { state.request=null; }
        stillInstalling(state);
        const bytes = new Uint8Array(await win.crypto.subtle.digest("SHA-256",data));
        const digest = Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("");
        if (data.byteLength!==runtimeBuild.size || digest!==runtimeBuild.digest)
            throw Error("Python 安装包校验失败，已停止解压。请检查网络后重试。");
        return new Uint8Array(data);
    }
}

async function setupStep(state,dir,exe,args,message,onLine) {
    stillInstalling(state);
    const proc = state.proc = await Subprocess.call({
        command:exe, arguments:args, workdir:dir, stderr:"pipe", environmentAppend:true,
        environment:{PIP_CONFIG_FILE:"nul", PYTHONHOME:null, PYTHONPATH:null,
            OPENAI_API_KEY:null, CODEX_API_KEY:null, TEMP:dir, TMP:dir}
    });
    async function drain(pipe,output) {
        let buffer="";
        try {
            while (true) {
                const chunk=await pipe.readString();
                if (!chunk) break;
                if (!output) continue;
                const lines=(buffer+chunk).split(/\r?\n/);
                buffer=lines.pop().slice(-2048);
                for (const line of lines) output(line);
            }
        } catch { /* Cancelling can close streams. */ }
    }
    const drains=Promise.all([drain(proc.stdout,onLine),drain(proc.stderr)]);
    try {
        if (state.cancelled) proc.kill(0);
        await proc.stdin.close();
        const {exitCode}=await proc.wait();
        await drains;
        stillInstalling(state);
        if (exitCode) throw Error(message+"（退出码 "+exitCode+"）");
    } finally {
        await proc.wait();
        state.proc=null;
    }
}

async function preparePython(win,state,managed,report) {
    report("正在检查本机安装条件…");
    if (!managed) throw Error("找不到 Windows 本地应用目录，请在运行环境中手动选择解释器。");
    const tar = PathUtils.join(Services.env.get("SystemRoot"),"System32","tar.exe");
    if (!await exists(tar)) throw Error("找不到 Windows 自带的 tar.exe。请更新 Windows 或手动配置环境。");
    const lock = await packaged(base+"windows-312.lock");
    const total = lock.split("\n").filter(line=>line.startsWith("https://")).length;
    if (!total) throw Error("无法读取排版依赖列表，请重新安装插件。");
    const data = await downloadRuntime(win,state,report);
    stillInstalling(state);
    await IOUtils.makeDirectory(managed,{createAncestors:true});
    const folder = "runtime-312-"+win.crypto.randomUUID();
    const dir = PathUtils.join(managed,folder);
    await IOUtils.makeDirectory(dir,{ignoreExisting:false});
    let ready=false;
    try {
        report("2/4  校验通过，正在解压 Python…",25);
        const archive=PathUtils.join(dir,"python.tar.gz");
        await IOUtils.write(archive,data);
        await setupStep(state,dir,tar,["-xzf","python.tar.gz"],"解压失败，请检查磁盘空间和目录权限。");
        await IOUtils.remove(archive);
        const python = PathUtils.join(dir,"python","python.exe");
        if (!await exists(python)) throw Error("解压后找不到 Python。");
        const run = (args,msg,line) => setupStep(state,dir,python,["-I","-u","-X","utf8",...args],msg,line);
        const pip = ["-m","pip","--isolated","--disable-pip-version-check","--no-input"];
        await IOUtils.writeUTF8(PathUtils.join(dir,"windows-312.lock"),lock);
        let count=0;
        report("3/4  正在从 PyPI 获取排版组件…",30);
        await run([...pip,"install","--no-index","--only-binary=:all:","--require-hashes","--no-deps",
            "--no-compile","--timeout","45","--retries","5","--progress-bar","off","-r","windows-312.lock"],
            "排版组件安装失败，请检查 PyPI 网络连接和剩余空间后重试。",line=>{
                if (/^\s*(Collecting|Processing) /.test(line) && count<total) {
                    count++;
                    report("3/4  正在获取排版组件 · "+count+" / "+total,30+42*count/total);
                }
                if (line.startsWith("Installing collected packages")) report("3/4  正在安装排版组件…",75);
            });
        report("4/4  正在检查依赖和 PDF 排版引擎…",85);
        await run([...pip,"check"],"依赖检查失败，请重新配置。");
        await run(["-c","import sys, pymupdf, httpx, joblib; assert sys.version_info[:3] == (3,12,16); from babeldoc.format.pdf.high_level import async_translate"],
            "无法加载排版引擎，请检查 Windows x64 运行库。");
        report("4/4  正在下载并校验字体和版面分析资源，首次可能需要几分钟…",92);
        await IOUtils.writeUTF8(PathUtils.join(dir,"warmup.py"),await packaged(base+"warmup.py"));
        await run(["warmup.py"],"排版资源准备失败，请检查网络并重试。已校验的资源将复用。",line=>{
            const match=/^asset (\d+)\/(\d+)$/.exec(line);
            if (match) report("4/4  正在准备字体和版面分析资源 · "+match[1]+" / "+match[2],
                92+7*Number(match[1])/Number(match[2]));
        });
        stillInstalling(state);
        state.committing=true;
        await IOUtils.writeUTF8(PathUtils.join(managed,"active-312.txt"),folder,
            {tmpPath:PathUtils.join(dir,"active.tmp")});
        ready=true;
        return python;
    } finally {
        if (!ready) {
            try { await IOUtils.remove(dir,{recursive:true}); }
            catch { Zotero.debug("PaperLingo: incomplete runtime could not be removed"); }
        }
    }
}


async function showPanel(win, settingsOnly=false) {
    if (current) {
        current.restore?.();
        current.panel.focus();
        return;
    }
    const entries = settingsOnly ? [] : await selectedPapers(win);
    const [markup, settingsMarkup, catalogJSON] = await Promise.all(
        ["panel.xhtml","settings.xhtml","models.json"].map(name => packaged(base + name)));
    const catalog = JSON.parse(catalogJSON);
    // Only migrate paths used by a previous installation. Never guess program
    // locations on a new user's machine.
    const upgrading = !!Services.prefs.getStringPref(setting("engineV2"),"") &&
        !Services.prefs.prefHasUserValue(registryKey);
    let models = await loadModels(upgrading);
    const defaults = upgrading ? {python:"D:\\PDF_Translator\\env\\python.exe",server:"D:\\PaperLingo\\runtime\\b13364\\llama-server.exe"} : {python:"",server:""};
    if (upgrading) {
        for (const key of Object.keys(defaults)) {
            if (await exists(defaults[key]) && !Services.prefs.prefHasUserValue(setting(key))) {
                Services.prefs.setStringPref(setting(key),defaults[key]);
            }
        }
    }
    const appData = Services.env.get("LOCALAPPDATA");
    const managed = validPath(appData) ? PathUtils.join(appData,"PaperLingo") : "";
    const autoPython = await findPython(managed);
    if (current) return;
    const doc = win.document;
    const host = doc.createElementNS(NS,"div");
    const root = host.attachShadow({mode:"closed"});
    const parsed = new DOMParser().parseFromString(markup, "application/xml");
    root.appendChild(doc.importNode(parsed.documentElement,true));
    const el = id => root.getElementById(id);
    const panel = el("panel");
    const settingsDoc = new DOMParser().parseFromString(settingsMarkup, "application/xml");
    panel.insertBefore(doc.importNode(settingsDoc.documentElement,true),el("summary"));
    // Keep terminology independent of the item, collection, library and engine.
    const termKey = "extensions.zotero." + PREFIX + "globalTerms";
    const terms = el("terms");
    terms.value = Services.prefs.getStringPref(termKey, "");
    let saved = terms.value;
    function saveTerms() {
        const text = terms.value;
        const info = el("termsInfo");
        try {
            if (text !== saved) {
                Services.prefs.setStringPref(termKey, text);
                saved = text;
            }
        } catch {
            info.className = "invalid";
            info.textContent = "保存失败，请复制备份后重试。";
            return;
        }
        const lines = text.split(/\r?\n/).filter(line => line.trim());
        const valid = lines.filter(line => /^\s*[^=＝→\s].*?(?:=|＝|→|翻译成)\s*\S/.test(line)).length;
        el("termsCount").textContent = valid ? " · " + valid + " 条" : "";
        el("termBadge").textContent = valid ? "("+valid+")" : "";
        info.className = valid === lines.length ? "" : "invalid";
        info.textContent = valid === lines.length
            ? (lines.length ? "已自动保存" : "输入后自动保存")
            : "已保存，" + (lines.length-valid) + " 行格式不完整，翻译时跳过";
    }
    terms.addEventListener("input", saveTerms);
    saveTerms();
    const state = current = { panel, dispose, proc:null, busy:false, cancelled:false };
    doc.documentElement.appendChild(host);
    function dispose() {
        saveTerms();
        state.cancelled = true;
        releasePause();
        state.request?.abort();
        state.proc?.kill(0);
        if (state.timer) win.clearInterval(state.timer);
        win.removeEventListener("unload",dispose);
        if (panel.open) panel.close();
        host.remove();
        if (current === state) current = null;
    }
    win.addEventListener("unload",dispose,{once:true});
    el("icon").src = base + "book.svg";
    const engine = el("engine");
    const selected = () => models.find(m => m.id===engine.value);
    const local = () => selected()?.name;
    const engineKey = setting("engineV2");
    const getPref = key => Services.prefs.getStringPref(setting(key),"");
    for (const key of ["useTerms","skipRefs","autoOpen"]) {
        const field = el(key);
        field.checked = Services.prefs.getBoolPref(setting(key),key!=="autoOpen");
        field.onchange = () => Services.prefs.setBoolPref(setting(key),field.checked);
    }
    for (const [key, fallback] of [["lang","zh"],["layout","dual"]]) {
        el(key).value = getPref(key) || fallback;
        if (!el(key).value) el(key).value = fallback;
        el(key).onchange = () => Services.prefs.setStringPref(setting(key),el(key).value);
    }
    for (const key of ["python","server"]) {
        const field = el(key);
        field.value = getPref(key);
        if (key==="python" && !await exists(field.value)) field.value=autoPython;
        field.onchange = () => {
            field.value = normalizePath(field.value);
            Services.prefs.setStringPref(setting(key),field.value);
            if (key==="python") {syncSetup(); syncEngine();}
        };
        el("pick-"+key).onclick = async () => {
            try {
                const exe = key==="python" ? "python.exe" : "llama-server.exe";
                const [path] = await chooseFiles(win,"选择 " + exe,exe);
                if (!path || current!==state) return;
                if (!validPath(path) || PathUtils.filename(path).toLowerCase()!==exe) throw Error("请选择本机的 "+exe+"。");
                field.value = path;
                field.onchange();
                status("已保存 "+exe+" 路径。");
            } catch (e) { status(e.message,true); }
        };
    }
    function syncSetup() {
        const configured = !!el("python").value;
        el("runtimeIntro").hidden = configured;
        el("switchRuntime").hidden = !configured;
        el("quick").open = configured && !models.length && engine.value!=="codex";
    }
    el("scope").onchange = () => {
        el("pages").hidden = el("scope").value !== "range";
        if (!el("pages").hidden) el("pages").focus();
    };
    function status(msg, bad=false) {
        el("status").textContent = msg;
        el("status").className = bad ? "bad" : "";
    }
    const categories = ["Models","Runtime","Terms","General"];
    let inSettings = settingsOnly;
    let category = "Models";
    function showCategory(next) {
        category = next;
        for (const name of categories) {
            el("section"+name).hidden = name!==next;
            el("tab"+name).setAttribute("aria-pressed",String(name===next));
        }
        if (next==="Runtime") el("environment").open = true;
        panel.scrollTop = 0;
        syncEngine();
    }
    for (const name of categories) {
        el("tab"+name).onclick = () => { status(""); showCategory(name); };
    }
    function changeView(settings) {
        if (state.busy || adding) return;
        inSettings = settings;
        status("");
        mode(false);
        if (settings) showCategory("Models");
        else el("lang").focus();
    }
    el("settingsButton").onclick = () => changeView(true);
    el("back").onclick = () => changeView(false);
    function syncEngine() {
        const model = selected();
        const cloud = engine.value==="codex";
        const empty = !model && !cloud;
        el("setupPython").disabled = el("switchRuntime").disabled = state.busy || adding;
        el("installModel").disabled = state.busy || adding || !el("python").value;
        el("go").disabled = empty || adding || !el("python").value;
        el("trial").disabled = el("test").disabled = el("go").disabled;
        el("back").disabled = adding;
        el("setupHint").hidden = !!el("python").value && !empty && (!model || !!el("server").value);
        el("setupHint").textContent = !el("python").value ? "请在设置中配置运行环境。" :
            empty ? "请在设置中添加模型，或选择 Codex。" : "请在设置的运行环境中指定推理程序。";
        el("test").hidden = !inSettings || category!=="Models" || state.busy || !el("open").hidden;
        el("codexhint").hidden = !cloud;
        el("localhint").hidden = !model;
        el("noModels").hidden = !empty || !el("python").value;
        el("editModel").hidden = !model;
        el("test").textContent = cloud ? "检查登录" : "测试模型";
        el("modelCount").textContent = models.length + " 个";
        engine.title = model?.path || "";
        if (model) {
            el("which").textContent = model.name + " · " + devices[model.device];
            el("modelName").value = model.name;
            el("device").value = model.device;
            el("activePath").textContent = model.path;
        }
    }
    function renderList(preferred) {
        engine.replaceChildren();
        function add(value, text) {
            const option = doc.createElementNS(NS,"option");
            option.value = value;
            option.textContent = text;
            engine.appendChild(option);
        }
        if (!models.length) add("","请添加本地模型");
        for (const m of models) add(m.id,m.name);
        add("codex","Codex · 自动");
        engine.value = preferred==="codex" || models.some(m=>m.id===preferred) ? preferred : (models[0]?.id || "");
        syncEngine();
    }
    function remember() {
        // A new profile that first chooses Codex must not trigger legacy discovery.
        if (!Services.prefs.prefHasUserValue(registryKey)) storeModels(models);
        Services.prefs.setStringPref(engineKey,engine.value);
    }
    function commit(next,id) {
        storeModels(next);
        models = next;
        renderList(id);
        remember();
    }
    let adding = false;
    renderList(getPref("engineV2"));
    engine.onchange = () => {status(""); syncEngine(); remember();};
    async function importModels(paths) {
        if (adding || state.busy || !paths.length || current!==state) return;
        adding = true;
        for (const id of ["pickModel","addPath","removeModel","engine","device","modelName"]) el(id).disabled=true;
        syncEngine();
        try {
            const next = models.slice();
            let last, count=0;
            const errors=[];
            for (const raw of paths) {
                const path = normalizePath(raw);
                try { await checkModel(path); }
                catch (e) { errors.push(e.message); continue; }
                last = next.find(m => pathKey(m.path)===pathKey(path));
                if (!last) {
                    const name = uniqueName(next,PathUtils.filename(path).replace(/\.gguf$/i,""));
                    last = {id:"gguf-"+win.crypto.randomUUID(),name,path,device:"auto"};
                    next.push(last);
                    count++;
                }
            }
            if (current!==state) return;
            if (last) {
                commit(next,last.id);
                el("newPath").value = "";
                if (!el("server").value || !el("python").value) el("environment").open=true;
            }
            const msg = count ? "已添加 "+count+" 个模型。" : last ? "列表中已有此模型，已选中。" : "";
            status(msg+(errors.length ? "有 "+errors.length+" 个文件未添加。"+errors[0] : "可点击「测试模型」试译。"),!!errors.length);
        } catch (e) { status("添加失败。"+e.message,true); }
        finally {
            adding = false;
            for (const id of ["pickModel","addPath","removeModel","engine","device","modelName"]) el(id).disabled=false;
            syncEngine();
        }
    }
    el("pickModel").onclick = async () => {
        try { await importModels(await chooseFiles(win,"导入本地模型","*.gguf",true)); }
        catch (e) { el("management").open=true; status("无法打开文件选择器，请在模型管理中粘贴文件路径。",true); }
    };
    el("addPath").onclick = () => importModels([el("newPath").value]);
    el("newPath").onkeydown = e => { if (e.key==="Enter") {e.preventDefault();el("addPath").click();} };
    el("device").onchange = el("modelName").onchange = () => {
        const active = selected();
        if (!active) return;
        const name = uniqueName(models.filter(m=>m!==active),el("modelName").value.trim() || active.name);
        try {
            commit(models.map(m=>m===active ? {...m,name,device:el("device").value} : m),active.id);
            status("已保存模型设置。");
        } catch (e) { syncEngine(); status(e.message,true); }
    };
    el("removeModel").onclick = () => {
        const active = selected();
        if (!active || adding || !Services.prompt.confirm(win,"从列表移除模型？","仅移除「"+active.name+"」的配置，磁盘上的模型文件会保留。")) return;
        commit(models.filter(m=>m!==active),"");
        status("已从列表移除，模型文件仍在原位置。");
    };


    const installDir = el("installDir");
    installDir.value = getPref("installRoot") || (managed ? PathUtils.join(managed,"local") : "");
    installDir.title = installDir.value;
    syncSetup();
    el("setupPython").onclick = el("switchRuntime").onclick = async () => {
        if (state.busy || adding) return;
        const before = el("python").value;
        if (before && !Services.prompt.confirm(win,"配置独立运行环境？",
            "将下载新的 Python 和排版组件，成功后切换解释器。原环境和模型会保留。")) return;
        state.cancelled=false;
        state.configuring=true;
        try {
            mode(true);
            const python = await preparePython(win,state,managed,(label,value)=>{
                if (state.cancelled) return;
                if (Number.isFinite(value)) el("bar").value=value;
                else el("bar").removeAttribute("value");
                status(label);
            });
            if (current!==state || state.cancelled) return;
            el("python").value=python;
            el("python").onchange();
            if (category==="Runtime") showCategory("Models");
            el("environment").open=false;
            status("独立运行环境已就绪。"+(engine.value==="codex" ? "请检查 Codex 登录。" :
                models.length ? "可在翻译窗口试译首页。" : "接下来请选择模型，点击「下载并安装」。"));
        } catch(e) {
            if (!state.cancelled) status(e.message+" 原有设置未更改。",true);
        } finally {
            if (current===state) {
                if (state.cancelled) status("已取消配置，原有设置未更改。");
                state.committing=false;
                state.configuring=false;
                mode(false);
            }
        }
    };
    el("pickDir").onclick = async () => {
        try {
            const {FilePicker} = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
            const picker = new FilePicker();
            picker.init(win,"选择安装位置，将在此创建 PaperLingo 子目录",picker.modeGetFolder);
            if (await picker.show() !== picker.returnOK || current!==state) return;
            const root = PathUtils.join(picker.file,"PaperLingo");
            if (!validPath(root)) throw Error("请选择本地磁盘。");
            installDir.value = installDir.title = root;
        } catch (e) { status(e.message,true); }
    };
    // Physical RAM is only a hint. It says nothing about available GPU memory.
    let ramGB = 0;
    try {
        ramGB = Math.round(Number(Services.sysinfo.getProperty("memsize")) / 2**30);
    } catch { /* The host may not expose system information. */ }
    for (const [key,entry] of Object.entries(catalog)) {
        const option = doc.createElementNS(NS,"option");
        option.value = key;
        option.textContent = entry.name+" · "+(entry.size/1e9).toFixed(2)+" GB";
        el("preset").appendChild(option);
    }
    el("preset").onchange = () => {
        const entry = catalog[el("preset").value];
        const warning = ramGB && entry.size > ramGB * 2**30 * 0.5
            ? "检测到约 "+ramGB+" GB 系统内存，建议先试较小模型。" : "";
        el("installInfo").textContent = warning+entry.note+" · "+entry.quant+
            "。自动配置运行库并试译。优先复用已下载的文件。";
    };
    el("preset").onchange();
    el("installModel").onclick = async () => {
        if (state.busy || adding) return;
        const python = normalizePath(el("python").value);
        if (!validPath(python) || !/\\python\.exe$/i.test(python)) {
            el("environment").open=true;
            status("请先点击「一键配置运行环境」，或手动选择已有的 python.exe。",true);
            return;
        }
        const root = installDir.value;
        if (!validPath(root)) {
            el("installOptions").open=true;
            status("请先选择安装位置。",true);
            return;
        }
        const preset = el("preset").value;
        const name = catalog[preset].name;
        const cpu = el("cpuOnly").checked;
        const job = {install:true, root, preset, cpu, mirror:el("modelSource").value==="mirror",
            known:models.map(m=>m.path), server:normalizePath(el("server").value)};
        let dir, testing=false;
        state.cancelled=false;
        state.installing=true;
        try {
            Services.prefs.setStringPref(setting("installRoot"),root);
            mode(true);
            status("正在检查已有模型和运行环境…");
            el("bar").removeAttribute("value");
            dir = await IOUtils.createUniqueDirectory(PathUtils.tempDir,"PaperLingoSetup");
            await IOUtils.writeUTF8(PathUtils.join(dir,"models.json"),catalogJSON);
            const asset = await invoke(state,job,python,dir,ev=>{
                if (state.cancelled) return;
                if (Number.isFinite(ev.progress)) el("bar").value=ev.progress;
                else el("bar").removeAttribute("value");
                status(ev.label);
            });
            if (state.cancelled) return;
            await checkModel(asset.path);
            const old = models.find(m=>pathKey(m.path)===pathKey(asset.path));
            const model = old ? {...old} : {
                id:"gguf-"+win.crypto.randomUUID(), name:uniqueName(models,name),
                path:asset.path,device:"auto"
            };
            if (cpu) model.device="cpu";
            testing=true;
            el("bar").removeAttribute("value");
            status("文件已就绪，正在试译短句…");
            const result = await invoke(state,{engine:"local",test:true,model,server:asset.server,
                    lang:"zh",terms:""},python,dir,ev=>{
                if (!state.cancelled) status("正在试译 · "+ev.label);
            });
            if (state.cancelled || current!==state) return;
            el("server").value=asset.server;
            el("server").onchange();
            el("python").onchange();
            commit(old ? models.map(m=>m===old ? model : m) : [...models,model],model.id);
            el("quick").open=false;
            status(model.name+" 已就绪，试译成功 · "+result.sample+" 已设为默认翻译模型。");
        } catch (e) {
            if (!state.cancelled) {
                status(e.message+(testing ? " 文件已保留，可在下载选项中尝试兼容模式。" : ""),true);
                if (testing) el("installOptions").open=true;
            }
        } finally {
            if (dir) {
                try { await IOUtils.remove(dir,{recursive:true}); } catch {}
            }
            if (current===state) {
                if (state.cancelled) status("安装已取消。再次安装可继续下载。");
                state.installing=false;
                mode(false);
            }
        }
    };

    function showSummary(job, result, layout, elapsed) {
        const direction = job.lang === "zh" ? "英译中" : "中译英";
        const scope = job.pages ? "第 " + job.pages.replace("-", "–") + " 页" : "全文";
        el("runInfo").textContent = [job.model?.name || "Codex",direction,layout,scope].join(" · ");
        el("skipCount").textContent = job.skipRefs ? (result.skipped
            ? "参考文献保留原文 · "+result.skipped+" 段" : "未识别到独立的参考文献章节") : "";
        el("total").textContent = duration(elapsed);
        el("average").textContent = duration(elapsed / result.pages);
        el("pageCount").textContent = result.pages + " 页";
        el("segments").textContent = result.segments + " 段";
        el("calls").textContent = result.calls + " 批";
        el("translationTime").textContent = duration(result.translationSeconds);
        status("");
    }


    // Only the current PDF is staged. A completed attachment belongs to its
    // original item even if the user changes Zotero selection during the run.
    const papers = entries.filter(e => !e.skip);
    const multiple = entries.length > 1;
    const filename = !papers.length ? "模型与翻译偏好 · 自动保存"
        : multiple ? "已选择 "+papers.length+" 篇 PDF · 使用相同翻译设置" : papers[0].name;
    el("filename").textContent = filename;
    el("filename").title = multiple ? filename : papers[0]?.file || "";
    const make = tag => doc.createElementNS(NS,tag);
    function drawEntry(entry) {
        if (!multiple) return;
        const row = entry.row;
        const text = make("span");
        text.textContent = entry.label || entry.name;
        text.title = entry.label && entry.label!==entry.name ? entry.label+" · "+entry.name : entry.name;
        const tag = make(entry.attachment ? "button" : "b");
        tag.textContent = entry.attachment ? "已完成 · 打开" : entry.phase;
        if (entry.attachment) tag.onclick = () => win.ZoteroPane.viewAttachment(entry.attachment.id);
        row.replaceChildren(text,tag);
        row.classList.toggle("active",entry===state.active && !entry.attachment && !entry.error);
        if (entry.error || entry.skip) {
            const note = make("small");
            note.textContent = entry.error || entry.skip;
            row.appendChild(note);
        }
    }
    if (multiple) {
        for (const entry of entries) {
            entry.row = make("li");
            el("queueList").appendChild(entry.row);
            entry.phase = entry.skip ? "已跳过" : "等待中";
            drawEntry(entry);
        }
        el("queueTitle").textContent = "翻译队列 · "+papers.length+" 篇待处理";
        el("go").textContent = "开始翻译 ("+papers.length+")";
        el("trial").textContent = "逐篇试译首页";
    }
    state.restore = () => {
        panel.classList.remove("minimized");
        panel.focus();
    };
    el("restore").onclick = state.restore;
    el("background").onclick = () => {
        panel.classList.add("minimized");
        el("restore").focus();
    };
    function tick() {
        const {clock,active} = state;
        if (!clock || !active || state.cancelled) return;
        const count = multiple ? (state.position+1)+" / "+papers.length+" · " : "";
        const pct = clock.percent+"%";
        el("elapsed").textContent = clockText(clock.elapsed());
        el("remaining").textContent = state.paused ? "已暂停" : clock.remaining();
        el("percentage").textContent = pct;
        el("bar").value = clock.percent;
        el("restore").textContent = "PaperLingo · "+count+(state.paused ? "已暂停" : pct)+"  展开";
        if (multiple) {
            const phase = state.paused ? "已暂停" : pct;
            if (active.phase!==phase && !active.error && !active.attachment) {
                active.phase=phase;
                drawEntry(active);
            }
        }
    }
    function progress(ev) {
        if (state.cancelled) return;
        if (ev.device) el("hardware").textContent = ev.device;
        if (ev.total>0) el("processed").textContent = ev.processed+" / "+ev.total;
        state.lastLabel = ev.label;
        state.clock.update(ev.progress);
        if (!state.paused) {
            status(ev.label);
            tick();
        }
    }
    async function gate() {
        if (state.paused) await state.paused;
        if (state.cancelled || current!==state) throw Error("已取消");
    }
    function releasePause() {
        state.resume?.();
        state.paused = state.resume = null;
        state.clock?.resume();
    }
    el("pause").onclick = async () => {
        if (!state.running || !state.dir || state.cancelled || el("pause").disabled) return;
        const marker = PathUtils.join(state.dir,"paused");
        el("pause").disabled = true;
        const resume = !!state.paused;
        try {
            if (resume) {
                await IOUtils.remove(marker,{ignoreAbsent:true});
                releasePause();
            } else {
                state.paused = new Promise(resolve => { state.resume=resolve; });
                state.clock.pause();
                await IOUtils.writeUTF8(marker,"1");
            }
            if (state.cancelled || !state.running) return;
            el("pause").textContent = resume ? "暂停" : "继续";
            status(resume ? state.lastLabel : "已暂停 · 正在执行的步骤会先完成");
            tick();
        } catch {
            if (!resume) releasePause();
            status("无法切换暂停状态，请检查临时目录后重试。",true);
        } finally {
            el("pause").disabled = state.saving || state.cancelled;
        }
    };

    async function translatePapers(job,python) {
        const layout = {dual:"左右对照",alternate:"交替页",mono:"单语"}[job.layout];
        const root = state.dir = await IOUtils.createUniqueDirectory(PathUtils.tempDir,"PaperLingo");
        let cursor = 0, keep = false;
        const folder = () => PathUtils.join(root,String(state.position));
        const removeFolder = async () => {
            try { await IOUtils.remove(folder(),{recursive:true,ignoreAbsent:true}); }
            catch { Zotero.debug("PaperLingo: temporary folder in use"); }
        };
        function markFailure(e) {
            if (!state.active) return;
            state.active.phase = "失败";
            state.active.error = e.message || "翻译失败";
            drawEntry(state.active);
            state.active = null;
        }
        async function next() {
            while (cursor<papers.length) {
                await gate();
                state.position = cursor++;
                const entry = state.active = papers[state.position];
                state.clock = new PaperClock(()=>win.performance.now());
                el("processed").textContent = "统计中";
                el("taskName").textContent = multiple ? entry.label : entry.name;
                el("taskName").title = entry.name;
                el("heading").textContent = multiple ? "翻译任务 · "+cursor+" / "+papers.length : "正在翻译";
                el("pause").disabled = false;
                progress({label:"正在准备原文…"});
                if (multiple) {
                    el("queueTitle").textContent = "翻译队列 · "+cursor+" / "+papers.length;
                    entry.row.scrollIntoView({block:"nearest"});
                }
                try {
                    await IOUtils.makeDirectory(folder());
                    await IOUtils.copy(entry.file,PathUtils.join(folder(),"source.pdf"));
                    await gate();
                    return state.position;
                } catch (e) {
                    if (state.cancelled) throw e;
                    markFailure(Error("无法读取 PDF，请检查附件和磁盘空间。"));
                    await removeFolder();
                }
            }
            return null;
        }
        async function save(result) {
            await gate();
            if (result.fileDone!==state.position) throw Error("队列与译文编号不符，已停止导入。");
            const entry = state.active;
            const file = PathUtils.join(folder(),"translated.pdf");
            state.saving = true;
            el("pause").disabled = true;
            el("stop").disabled = cursor===papers.length;
            progress({label:"正在添加译文附件…",progress:99});
            try {
                entry.attachment = await addTranslation(entry,file,job,layout);
                entry.result = result;
                entry.seconds = state.clock.elapsed();
                entry.phase = "已完成";
                drawEntry(entry);
                state.active = null;
                await removeFolder();
            } catch {
                keep = true;
                markFailure(Error("导入失败。译文暂存于 "+file));
                for (const path of await IOUtils.getChildren(folder())) {
                    if (PathUtils.filename(path)!=="translated.pdf") await IOUtils.remove(path,{recursive:true});
                }
            } finally {
                state.saving = false;
                el("stop").disabled = false;
            }
            return next();
        }
        try {
            // A worker stays alive across successful documents. On failure,
            // isolate the next document in a fresh process with a clean model.
            while (!state.cancelled && cursor<papers.length) {
                const slot = await next();
                if (slot===null) break;
                try {
                    el("hardware").textContent = job.model ? "检测中" : "Codex 云端";
                    await invoke(state,{...job,slot},python,root,progress,save);
                } catch (e) {
                    if (state.cancelled) break;
                    if (state.active) {
                        markFailure(e);
                        await removeFolder();
                    }
                }
            }
        } finally {
            state.dir = null;
            if (!keep) {
                try { await IOUtils.remove(root,{recursive:true}); }
                catch { Zotero.debug("PaperLingo: temporary files could not be removed"); }
            }
        }
    }

    function finishQueue(job) {
        state.running = false;
        releasePause();
        win.clearInterval(state.timer);
        state.active = null;
        const success = papers.filter(e => e.attachment);
        const failures = papers.filter(e => e.error);
        const cancelled = papers.length-success.length-failures.length;
        const cancelNote = job.engine==="codex" ? "已发送的请求仍可能使用额度。" : "";
        if (multiple) {
            for (const entry of papers) {
                if (!entry.attachment && !entry.error) entry.phase = "已取消";
                drawEntry(entry);
            }
            mode(false,true);
            el("summary").hidden = el("open").hidden = true;
            el("heading").textContent = state.cancelled ? "队列已取消" : "队列处理完成";
            el("queueTitle").textContent = "已完成 "+success.length+" · 失败 "+failures.length+
                " · 取消 "+cancelled+" · 跳过 "+(entries.length-papers.length);
            status(state.cancelled ? cancelNote : "");
            el("restore").textContent = "PaperLingo · 完成 "+success.length+" / "+papers.length+"  查看";
        } else if (success.length) {
            const entry = success[0];
            showSummary(job,entry.result,{dual:"左右对照",alternate:"交替页",mono:"单语"}[job.layout],entry.seconds);
            el("open").onclick = () => { dispose(); win.ZoteroPane.viewAttachment(entry.attachment.id); };
            mode(false,true);
            el("restore").textContent = "PaperLingo · 翻译完成  查看";
            if (el("autoOpen").checked && !panel.classList.contains("minimized")) el("open").click();
        } else {
            if (panel.classList.contains("minimized")) {
                mode(false,true);
                el("summary").hidden = el("open").hidden = true;
                el("heading").textContent = "翻译未完成";
                el("restore").textContent = "PaperLingo · 翻译未完成  查看";
            } else mode(false);
            status(state.cancelled ? "已取消。"+cancelNote : failures[0]?.error || "翻译失败。",!state.cancelled);
        }
    }

    function mode(busy, completed=false) {
        state.busy = busy;
        const title = inSettings ? "PaperLingo 设置" : "PaperLingo 论文翻译";
        el("heading").textContent = state.configuring ? "正在配置独立运行环境"
            : state.installing ? "正在安装本地模型"
            : completed ? "翻译完成，译文已保存" : title;
        el("summary").hidden = !completed;
        el("meter").hidden = !busy;
        const running = !!state.running;
        panel.classList.toggle("tracking",running || (completed && multiple));
        el("taskInfo").hidden = el("pause").hidden = el("background").hidden = !running;
        el("queueBox").hidden = !multiple || inSettings || (busy && !running);
        el("filename").textContent = running ? state.engineName : filename;
        el("open").hidden = !completed;
        const compact = busy || completed;
        for (const id of ["setup","settingsButton","trial","go"]) el(id).hidden = compact || inSettings;
        el("settings").hidden = compact || !inSettings;
        el("back").hidden = compact || !inSettings || settingsOnly;
        el(inSettings ? "modelSlot" : "engineSlot").appendChild(el("engineLabel"));
        if (!compact) panel.scrollTop = 0;
        syncEngine();
        el("stop").textContent = busy ? (state.configuring ? "取消配置" : state.installing ? "取消安装" : "取消任务") : "关闭";
        if (running && multiple) el("stop").textContent = "全部取消";
        el("stop").disabled = false;
        if (panel.open) panel.close();
        panel.classList.toggle("compact",compact);
        if (compact) panel.show();
        else panel.showModal();
    }
    function stop() {
        if (!state.busy) return dispose();
        if (el("stop").disabled || state.committing) return;
        state.cancelled = true;
        releasePause();
        state.request?.abort();
        state.proc?.kill(0);
        el("pause").disabled = el("stop").disabled = true;
        status("正在取消…");
    }
    el("stop").onclick = stop;
    panel.oncancel = e => { e.preventDefault(); stop(); };
    async function start(test, trial=false) {
        if (state.busy || adding || (!test && (!papers.length || inSettings))) return;
        saveTerms();
        let dir;
        state.cancelled = false;
        try {
            const range = !trial && el("scope").value === "range";
            const pages = trial ? "1" : range ? el("pages").value.trim() : "";
            if (!test && range && !/^[1-9]\d{0,5}(-[1-9]\d{0,5})?$/.test(pages))
                throw Error("请输入单页或连续页码，例如 3 或 2-6。");
            const read = k => el(k).value.trim();
            const model = selected();
            if (!model && engine.value!=="codex") throw Error("请先添加并选择本地模型。");
            const python = normalizePath(read("python"));
            const server = normalizePath(read("server"));
            if (!validPath(python) || !/\\python\.exe$/i.test(python) ||
                (model && (!validPath(server) || !/\\llama-server\.exe$/i.test(server)))) {
                changeView(true);
                showCategory("Runtime");
                throw Error(model ? "请在运行环境中选择 python.exe 和 llama-server.exe。" : "请在运行环境中选择 python.exe。");
            }
            const job = {test, pages, engine:model ? "local" : "codex", lang:read("lang"),layout:read("layout"),
                skipRefs:el("skipRefs").checked, terms:test || !el("useTerms").checked ? "" : read("terms"), ...(model ? {model,server} : {})};
            remember();
            for (const k of ["lang","layout","python","server"]) Services.prefs.setStringPref(setting(k),read(k));
            if (test) {
                mode(true);
                el("bar").removeAttribute("value");
                status(model ? "正在加载模型…" : "正在检查本机 ChatGPT 登录…");
                dir = await IOUtils.createUniqueDirectory(PathUtils.tempDir,"PaperLingo");
                const result = await invoke(state,job,python,dir,ev => status(ev.label));
                status(model ? model.name+" 测试通过 · "+result.sample : "已检测到 Codex 的 ChatGPT 登录 · 尚未发送论文");
                return;
            }
            state.running = true;
            state.engineName = model?.name || "Codex";
            for (const entry of papers) entry.error = null;
            el("pause").textContent = "暂停";
            el("pause").disabled = true;
            el("hardware").textContent = model ? "检测中" : "Codex 云端";
            mode(true);
            state.timer = win.setInterval(tick,500);
            try {
                await translatePapers(job, python);
            } catch (e) {
                if (!state.cancelled) {
                    for (const entry of papers) {
                        if (entry.attachment || entry.error) continue;
                        entry.error = e.message;
                        entry.phase = "失败";
                    }
                }
            } finally {
                if (current===state) finishQueue(job);
            }
        } catch (e) {
            status(state.cancelled ? "已取消" : e.message,!state.cancelled);
        } finally {
            if (dir) {
                try { await IOUtils.remove(dir,{recursive:true}); } catch {}
            }
            if (test && current===state && state.busy) mode(false);
        }
    }
    el("trial").onclick = () => start(false,true);
    el("go").onclick = () => start(false);
    el("test").onclick = () => start(true);
    inSettings = settingsOnly || !el("python").value || !engine.value || (!!selected() && !el("server").value);
    showCategory("Models");
    mode(false);
    return {el, start, state};
}
