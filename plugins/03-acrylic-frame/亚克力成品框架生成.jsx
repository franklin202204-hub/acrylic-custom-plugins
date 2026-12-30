#target illustrator
/*
 * 亚克力成品框架生成（冰箱贴 / 钥匙扣通用）
 * 选好处理好的图片文件夹后：
 *   逐张图片 → 巡边 → 开钥匙孔（可关闭）→ 合并成一个外轮廓 → 图片嵌入 → 整件成组
 *   最后按网格排好并输出 AI + 框架核对报告。
 * 巡边、开孔、合并沿用原「亚克力自动排版 V3.1.8」里的同一套生产模块。
 */
(function () {
    var home = File($.fileName).parent;
    var SCRIPT_TITLE = "亚克力成品框架生成 · 选图片文件夹直接出框架";
    var DEFAULTS = {
        longestMM: 50.5,
        offsetMM: 2.5,
        outerMM: 8,
        innerMM: 2.5,
        spacingMM: 10,
        cols: 10,
        marginMM: 10,
        makeHole: true,
        autoFit: true
    };
    var production = null, testProduction = null;

    function mm(v) { return Number(v) * 72 / 25.4; }
    function trim(s) { return String(s == null ? "" : s).replace(/^\s+|\s+$/g, ""); }
    function pad2(n) { return n < 10 ? "0" + n : String(n); }
    function timestamp() {
        var d = new Date();
        return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "-" + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
    }
    function nowMs() { return new Date().getTime(); }

    function loadProduction() {
        if (production) { return production; }
        if ($.global.__FRAME_TEST_PRODUCTION__) {
            testProduction = $.global.__FRAME_TEST_PRODUCTION__;
            production = testProduction;
            return production;
        }
        var file = new File(home.fsName + "/钥匙扣提速.jsx");
        if (!file.exists) { throw Error("缺少 钥匙扣提速.jsx，请保持本文件夹完整"); }
        $.global.__ACRYLIC_PRODUCTION_API__ = null;
        $.evalFile(file);
        production = $.global.__ACRYLIC_PRODUCTION_API__;
        if (!production || typeof production.process !== "function") { throw Error("巡边开孔模块加载失败"); }
        if (typeof production.enable === "function") { production.enable(); }
        return production;
    }

    function listImages(folder) {
        var files = folder.getFiles(), out = [], i, f;
        for (i = 0; i < files.length; i++) {
            f = files[i];
            if (f instanceof File && /\.(png|jpe?g|tiff?|psd|bmp)$/i.test(f.name)) { out.push(f); }
        }
        out.sort(function (a, b) { return naturalCompare(decodeName(a), decodeName(b)); });
        return out;
    }
    function naturalCompare(a, b) {
        var x = String(a).toLowerCase().match(/\d+|\D+/g) || [], y = String(b).toLowerCase().match(/\d+|\D+/g) || [], i;
        for (i = 0; i < Math.min(x.length, y.length); i++) {
            if (x[i] === y[i]) { continue; }
            if (/^\d+$/.test(x[i]) && /^\d+$/.test(y[i])) {
                if (Number(x[i]) !== Number(y[i])) { return Number(x[i]) - Number(y[i]); }
            } else { return x[i] < y[i] ? -1 : 1; }
        }
        return x.length - y.length;
    }
    function stem(name) { return String(name).replace(/\.[^.]+$/, ""); }
    function decodeName(file) { try { return File.decode(file.name); } catch (e) { return file.name; } }
    function skuOf(name) {
        var m = String(name).match(/\d{8,}/);
        if (m) { return m[0]; }
        return stem(name).replace(/[\\\/:*?"<>|\s]+/g, "_");
    }
    function uniqueName(base, used) {
        if (!used[base]) { used[base] = 1; return base; }
        used[base]++;
        return base + "_" + used[base];
    }

    function directGroup(doc, name) {
        var i, j, layers = doc.layers, items, g;
        for (i = 0; i < layers.length; i++) {
            items = layers[i].pageItems;
            for (j = 0; j < items.length; j++) {
                g = items[j];
                if (g.parent === layers[i] && g.typename === "GroupItem" && g.name === name) { return g; }
            }
        }
        return null;
    }

    function buildSummaryDoc() {
        var doc = app.documents.add(DocumentColorSpace.CMYK);
        return doc;
    }

    function fallbackMessage(e) {
        var msg = String(e && e.message ? e.message : e);
        if (e && typeof e.line !== "undefined") { msg += "（行 " + e.line + "）"; }
        return msg;
    }

    function processOne(file, cfg, summary, layerName, progress) {
        var space = DocumentColorSpace.CMYK;
        var doc = app.documents.add(space);
        var layer = null;
        try {
            var imageMm = Number(cfg.longestMM) - 2 * Number(cfg.offsetMM);
            if (!(imageMm > 0)) { throw Error("成品尺寸须大于两倍巡边偏移"); }
            doc.layers[0].name = "work";
            var group = doc.layers[0].groupItems.add();
            group.name = "artwork";
            var placed = doc.placedItems.add();
            placed.file = file;
            placed.move(group, ElementPlacement.PLACEATEND);
            placed.name = "1";
            var pct = mm(imageMm) / Math.max(placed.width, placed.height) * 100;
            placed.resize(pct, pct, true, true, true, true, pct, Transformation.CENTER);
            var b = placed.geometricBounds;
            placed.translate(-b[0] + mm(20), -b[1] - mm(20));
            var side = mm(Number(cfg.longestMM) + 60);
            doc.artboards[0].artboardRect = [0, 0, side, -side];
            placed.embed();
            app.redraw();
            var kind = cfg.makeHole ? "keychain" : "magnet";
            production.process(doc, group, {
                kind: kind,
                offsetMm: Number(cfg.offsetMM),
                keyholeOuterMm: Number(cfg.outerMM),
                keyholeInnerMm: Number(cfg.innerMM),
                merge: true,
                cutlineLongestMm: Number(cfg.longestMM),
                fastVector: true,
                reuseDocuments: true,
                cacheContours: true,
                sourceFile: file.fsName,
                cacheSourceFile: file.fsName,
                autoFitContours: !!cfg.autoFit,
                reuseCompatibleResults: false,
                deferDiagnostics: false,
                failureFolder: null,
                onStage: function (text) { if (progress) { progress(text); } }
            });
            app.redraw();
            var cutGroup = directGroup(doc, "production_contours");
            var artGroup = directGroup(doc, "artwork");
            if (!cutGroup || !artGroup) { throw Error("成品结构不完整：未找到图案组或刀线组"); }

            layer = summary.layers.add();
            layer.name = layerName;
            summary.activeLayer = layer;
            var cutCopy = cutGroup.duplicate(layer, ElementPlacement.PLACEATEND);
            cutCopy.name = "production_contours";
            var artCopy = artGroup.duplicate(layer, ElementPlacement.PLACEATEND);
            artCopy.name = "artwork";
            if (!cutCopy || !artCopy) { throw Error("成品复制失败"); }
            var wrap = layer.groupItems.add();
            wrap.name = "acrylic_product_v313";
            cutCopy.move(wrap, ElementPlacement.PLACEATEND);
            artCopy.move(wrap, ElementPlacement.PLACEATEND);

            var wb = wrap.geometricBounds;
            var result = {
                ok: true,
                sku: layerName.replace(/^定制ID_/, ""),
                layer: layer,
                wrap: wrap,
                bounds: [wb[0], wb[1], wb[2], wb[3]],
                contours: cutCopy.pageItems.length,
                widthMM: (wb[2] - wb[0]) * 25.4 / 72,
                heightMM: (wb[1] - wb[3]) * 25.4 / 72
            };
            try { doc.close(SaveOptions.DONOTSAVECHANGES); } catch (closeErr) { }
            try { summary.activate(); } catch (actErr) { }
            return result;
        } catch (e) {
            if (layer) { try { layer.remove(); } catch (ignore1) { } }
            try { if (doc && doc.typename === "Document") { doc.close(SaveOptions.DONOTSAVECHANGES); } } catch (ignore2) { }
            try { summary.activate(); } catch (ignore3) { }
            throw e;
        }
    }

    function layoutItems(summary, items, cfg) {
        if (!items.length) { return; }
        var cols = Math.max(1, Number(cfg.cols) || 10), i, r, c, b;
        var maxW = 0, maxH = 0, rows;
        for (i = 0; i < items.length; i++) {
            b = items[i].bounds;
            maxW = Math.max(maxW, b[2] - b[0]);
            maxH = Math.max(maxH, b[1] - b[3]);
        }
        rows = Math.ceil(items.length / cols);
        var margin = mm(cfg.marginMM), gap = mm(cfg.spacingMM);
        var W = 2 * margin + cols * maxW + (cols - 1) * gap;
        var H = 2 * margin + rows * maxH + (rows - 1) * gap;
        summary.artboards[0].artboardRect = [0, 0, W, -H];
        summary.artboards[0].name = "成品框架";
        for (i = 0; i < items.length; i++) {
            r = Math.floor(i / cols); c = i % cols;
            b = items[i].bounds;
            var w = b[2] - b[0], h = b[1] - b[3];
            var targetLeft = margin + c * (maxW + gap) + (maxW - w) / 2;
            var targetTop = -(margin + r * (maxH + gap) + (maxH - h) / 2);
            items[i].wrap.translate(targetLeft - b[0], targetTop - b[1]);
            items[i].finalBounds = items[i].wrap.geometricBounds;
        }
    }

    function writeReport(path, items, failures, cfg, totalMs) {
        var f = new File(path); f.encoding = "UTF-8";
        if (!f.open("w")) { throw Error("无法写入报告：" + path); }
        try {
            f.writeln("状态\t图片\t定制ID\t轮廓数\t内孔\t宽(mm)\t高(mm)\t耗时(秒)\t原因");
            var i, it;
            for (i = 0; i < items.length; i++) {
                it = items[i];
                f.writeln(["成功", it.fileName, it.sku, it.contours, (cfg.makeHole ? (it.contours > 1 ? 1 : 0) : 0),
                    it.widthMM.toFixed(2), it.heightMM.toFixed(2), (it.ms / 1000).toFixed(1), ""].join("\t"));
            }
            for (i = 0; i < failures.length; i++) {
                it = failures[i];
                f.writeln(["失败", it.fileName, it.sku, "", "", "", "", (it.ms / 1000).toFixed(1), it.reason].join("\t"));
            }
            f.writeln("");
            f.writeln("汇总\t总数 " + (items.length + failures.length) + "\t成功 " + items.length + "\t失败 " + failures.length +
                "\t成品最长边 " + cfg.longestMM + "mm\t巡边偏移 " + cfg.offsetMM + "mm\t" + (cfg.makeHole ? ("开钥匙孔 外径" + cfg.outerMM + " 内径" + cfg.innerMM) : "不开孔") +
                "\t总耗时 " + (totalMs / 1000).toFixed(1) + "秒");
        } finally { f.close(); }
    }

    function runBatch(cfg, hooks) {
        var progress = hooks && hooks.onProgress ? hooks.onProgress : function () { };
        var startAll = nowMs();
        loadProduction();
        var folder = new Folder(cfg.imageFolder);
        if (!folder.exists) { throw Error("图片文件夹不存在：" + cfg.imageFolder); }
        var files = listImages(folder);
        if (!files.length) { throw Error("所选文件夹里没有 PNG/JPG/TIFF/PSD/BMP 图片。"); }
        var outDir = new Folder(cfg.outDir || (folder.fsName + "/成品框架"));
        if (!outDir.exists && !outDir.create()) { throw Error("无法创建输出文件夹：" + outDir.fsName); }
        var ts = timestamp();
        var summary = null, items = [], failures = [], used = {}, oldLevel = app.userInteractionLevel;
        var total = files.length, i, t0, f, sku, layerName, res, batchError = null;
        try {
            app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
            summary = buildSummaryDoc();
            summary.layers[0].name = "临时空层";
            for (i = 0; i < total; i++) {
                f = files[i]; var fname = decodeName(f); sku = skuOf(fname); t0 = nowMs();
                layerName = "定制ID_" + uniqueName(sku, used);
                progress("正在处理 " + (i + 1) + "/" + total + "：" + fname);
                try {
                    res = processOne(f, cfg, summary, layerName, function (text) { progress("正在处理 " + (i + 1) + "/" + total + "：" + fname + " · " + text); });
                    res.fileName = fname; res.ms = nowMs() - t0;
                    items.push(res);
                } catch (itemErr) {
                    if (itemErr && itemErr.stopBatch) { throw itemErr; }
                    failures.push({ fileName: fname, sku: sku, reason: fallbackMessage(itemErr), ms: nowMs() - t0 });
                }
            }
            // 删除建文档时的空层
            try {
                if (summary.layers.length > 1) {
                    var empty = summary.layers.getByName("临时空层");
                    if (empty.pageItems.length === 0 && empty.layers.length === 0) { empty.remove(); }
                } else { summary.layers[0].name = "成品框架"; }
            } catch (ignoreLayer) { }

            var aiFile = new File(outDir.fsName + "/成品框架_" + ts + ".ai");
            var reportFile = new File(outDir.fsName + "/框架报告_" + ts + ".tsv");
            if (items.length) {
                progress("正在排版 " + items.length + " 个成品框架…");
                layoutItems(summary, items, cfg);
                summary.activate();
                app.redraw();
                var saveOpts = new IllustratorSaveOptions();
                saveOpts.pdfCompatible = true;
                saveOpts.embedLinkedFiles = true;
                summary.saveAs(aiFile, saveOpts);
            } else {
                try { summary.close(SaveOptions.DONOTSAVECHANGES); summary = null; } catch (ignoreClose) { }
            }
            writeReport(reportFile.fsName, items, failures, cfg, nowMs() - startAll);
            var msg = "完成：成功 " + items.length + "，失败 " + failures.length + "，共 " + total + " 张。";
            if (items.length) { msg += "\nAI：" + aiFile.fsName; }
            msg += "\n报告：" + reportFile.fsName;
            if (failures.length) {
                msg += "\n失败项：";
                for (i = 0; i < failures.length && i < 8; i++) { msg += "\n  " + failures[i].fileName + "：" + failures[i].reason; }
                if (failures.length > 8) { msg += "\n  ……其余见报告"; }
            }
            return msg;
        } catch (e) {
            batchError = e;
            try { if (summary && summary.typename === "Document") { summary.close(SaveOptions.DONOTSAVECHANGES); } } catch (ignoreSummary) { }
            throw e;
        } finally {
            try { app.userInteractionLevel = oldLevel; } catch (ignoreLevel) { }
            try { if (production && typeof production.cleanup === "function") { production.cleanup(); } } catch (ignoreCleanup) { }
        }
    }

    // ---------------- 测试入口（COM时设置 $.global.__FRAME_SILENT=true） ----------------
    if ($.global.__FRAME_SILENT) {
        $.global.__FRAME_RUN = function (cfg) {
            try { return runBatch(cfg, null); } catch (e) { return "ERR " + fallbackMessage(e); }
        };
        return;
    }

    // ---------------- UI ----------------
    var win = new Window("dialog", SCRIPT_TITLE);
    win.orientation = "column"; win.alignChildren = ["fill", "top"]; win.spacing = 8; win.margins = 16;
    win.add("statictext", undefined, "1. 选择已经处理好的图片文件夹（卡通/抠图后的透明 PNG/JPG，文件名带定制SKU即可）");
    var g1 = win.add("group");
    var defaultFolderStr = "";
    var folderPath = g1.add("edittext", undefined, defaultFolderStr);
    folderPath.characters = 58;
    var chooseBtn = g1.add("button", undefined, "选择文件夹");
    win.add("statictext", undefined, "2. 输出文件夹（默认在所选图片文件夹下自动新建「成品框架」，也可以自己选择其他文件夹）");
    var gOut = win.add("group");
    var outFolderPath = gOut.add("edittext", undefined, "");
    outFolderPath.characters = 58;
    var chooseOutBtn = gOut.add("button", undefined, "选择输出文件夹");
    win.add("statictext", undefined, "输出文件名自动带时间：成品框架_时间.ai + 框架报告_时间.tsv。");
    var pn = win.add("panel", undefined, "参数（成品最长边可选 50 / 50.5 / 80mm 或自定义）");
    pn.alignChildren = "left";
    var gr = pn.add("group");
    gr.add("statictext", undefined, "成品最长边");
    var presetL = gr.add("dropdownlist", undefined, ["50mm（钥匙扣）", "50.5mm（冰箱贴）", "80mm（以后备用）", "自定义"]);
    presetL.selection = 1;
    var inpL = gr.add("edittext", undefined, "50.5"); inpL.characters = 5;
    gr.add("statictext", undefined, "mm");
    gr.add("statictext", undefined, "  巡边偏移 mm"); var inpOff = gr.add("edittext", undefined, "2.5"); inpOff.characters = 4;
    gr.add("statictext", undefined, "  孔外径 mm"); var inpOuter = gr.add("edittext", undefined, "8"); inpOuter.characters = 4;
    gr.add("statictext", undefined, "  孔内径 mm"); var inpInner = gr.add("edittext", undefined, "2.5"); inpInner.characters = 4;
    presetL.onChange = function () {
        var idx = presetL.selection.index;
        var vals = [50, 50.5, 80];
        if (idx >= 0 && idx < vals.length) { inpL.text = String(vals[idx]); }
    };
    var gr2 = pn.add("group");
    gr2.add("statictext", undefined, "成品间距 mm"); var inpGap = gr2.add("edittext", undefined, "10"); inpGap.characters = 4;
    gr2.add("statictext", undefined, "  每行个数"); var inpCols = gr2.add("edittext", undefined, "10"); inpCols.characters = 4;
    var ckHole = pn.add("checkbox", undefined, "开钥匙孔并合并成一个外轮廓（不勾选＝只巡边合并不打孔，适合不需要孔的冰箱贴）"); ckHole.value = true;
    var ckFit = pn.add("checkbox", undefined, "按实际轮廓自动校正到成品最长边（含透明留白的图片）"); ckFit.value = true;
    pn.add("statictext", undefined, "每个成品 = 嵌入的图片 + 外轮廓刀线（+钥匙孔），整件成组，组名/图层名用「定制ID_SKU」。");
    pn.add("statictext", undefined, "输出是一个 AI 汇总文件，按网格摆好成品框架，供你再用排版插件排 8 开刀版。");
    var status = win.add("statictext", undefined, "请选择图片文件夹。", { multiline: true }); status.preferredSize = [620, 30];
    var errorBox = win.add("edittext", undefined, "", { multiline: true, readonly: true, scrolling: true }); errorBox.preferredSize = [620, 54];
    var ag = win.add("group"); ag.alignment = "right";
    var btnCancel = ag.add("button", undefined, "取消", { name: "cancel" });
    var btnOk = ag.add("button", undefined, "开始生成成品框架");

    function numField(txt, label, min, max) {
        var v = Number(trim(txt));
        if (!isFinite(v) || v < min || v > max) { throw Error(label + "需为 " + min + "–" + max + " 的数字。"); }
        return v;
    }
    chooseBtn.onClick = function () {
        var f = Folder.selectDialog("选择处理好的图片文件夹");
        if (!f) { return; }
        folderPath.text = f.fsName;
        outFolderPath.text = f.fsName + "/成品框架";
        errorBox.text = "";
        try {
            var n = listImages(f).length;
            status.text = "已选文件夹，共找到 " + n + " 张图片。";
        } catch (e) { status.text = "读取图片文件夹失败。"; }
    };
    chooseOutBtn.onClick = function () {
        try {
            var cur = trim(outFolderPath.text);
            if (cur) {
                var cd = new Folder(cur);
                if (cd.exists) { Folder.current = cd; }
                else if (cd.parent && cd.parent.exists) { Folder.current = cd.parent; }
            }
        } catch (ignOutStart) { }
        var f = Folder.selectDialog("选择输出文件夹");
        if (!f) { return; }
        outFolderPath.text = f.fsName;
        errorBox.text = "";
    };
    var cfgOut = null;
    btnOk.onClick = function () {
        try {
            var folderStr = trim(folderPath.text);
            if (!folderStr) { throw Error("请先选择图片文件夹。"); }
            var folder = new Folder(folderStr);
            if (!folder.exists) { throw Error("文件夹不存在：" + folderStr); }
            if (!listImages(folder).length) { throw Error("所选文件夹里没有图片。"); }
            var outFolderStr = trim(outFolderPath.text);
            if (!outFolderStr) { outFolderStr = folder.fsName + "/成品框架"; outFolderPath.text = outFolderStr; }
            var cfg = {
                imageFolder: folderStr,
                outDir: outFolderStr,
                longestMM: numField(inpL.text, "成品最长边", 10, 600),
                offsetMM: numField(inpOff.text, "巡边偏移", 0.1, 20),
                outerMM: numField(inpOuter.text, "孔外径", 1, 30),
                innerMM: numField(inpInner.text, "孔内径", 0.5, 29),
                spacingMM: numField(inpGap.text, "成品间距", 0, 100),
                cols: numField(inpCols.text, "每行个数", 1, 50),
                marginMM: 10,
                makeHole: ckHole.value,
                autoFit: ckFit.value
            };
            if (cfg.innerMM >= cfg.outerMM) { throw Error("孔内径必须小于孔外径。"); }
            if (cfg.longestMM <= 2 * cfg.offsetMM) { throw Error("成品最长边必须大于两倍巡边偏移。"); }
            if (Math.floor(cfg.cols) !== cfg.cols) { throw Error("每行个数需为整数。"); }
            cfgOut = cfg; win.close(1);
        } catch (e) { errorBox.text = fallbackMessage(e); }
    };
    if (win.show() === 1 && cfgOut) {
        var prog = new Window("palette", "正在生成成品框架");
        prog.orientation = "column"; prog.alignChildren = "left"; prog.margins = 14; prog.spacing = 8;
        var pText = prog.add("statictext", undefined, "准备中…", { multiline: true });
        pText.preferredSize = [460, 48];
        prog.add("statictext", undefined, "正在本机 Illustrator 内处理，不抢鼠标键盘、不锁屏；可切换到其他软件继续操作。", { multiline: true });
        var lastText = "", lastUi = 0;
        prog.show();
        try {
            var result = runBatch(cfgOut, { onProgress: function (text) {
                if (text === lastText) { return; }
                lastText = text;
                try { pText.text = text; } catch (e) { }
                var t = nowMs();
                if (t - lastUi > 250) { lastUi = t; try { prog.update(); } catch (e2) { } }
            } });
            prog.close();
            alert(result);
        } catch (e3) {
            try { prog.close(); } catch (ignoreProg) { }
            alert("生成中断：" + fallbackMessage(e3));
        }
    }
}());