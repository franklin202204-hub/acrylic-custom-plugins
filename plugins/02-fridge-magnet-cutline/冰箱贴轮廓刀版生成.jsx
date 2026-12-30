#target illustrator
/*
 * 冰箱贴轮廓刀版生成 v1.1
 * 用途：读取核对修改后的「冰箱贴图文_*.ai」，把每个成品组（图片 + 文字）当作整体，
 *       巡边偏移后合并成一个外轮廓刀线；再对最终路径做 +3mm → -3mm 圆角偏移并只保留 -3mm 结果；不排版、不开孔。
 *       保存前把成品的全部文字转曲（创建轮廓），发厂文件不含活字、不依赖字体。
 * 输出：只输出一个原图文副本 + 刀线图层的 AI（不再生成纯轮廓 AI、纯轮廓图片或报告文件）。
 * 依赖同目录「矢量运算.jsx」（原巡边模块里的直接矢量偏移/合并）。
 */
(function () {
    var home = File($.fileName).parent;
    var SCRIPT_TITLE = "冰箱贴轮廓刀版 v1.1";
    var CUT_LAYER_NAME = "刀线（轮廓刀版）";
    var PREFS_FILE = new File(Folder.userData.fsName + "/FridgeOutline_v1_prefs.txt");
    var mm = 72 / 25.4;
    var DROP_SHADOW_EFFECT = '<LiveEffect name="Adobe Drop Shadow"><Dict data="R opac 1 R xoff 0 R yoff 0 R blur 0 B dark 1 I mode 2 "/></LiveEffect>';
    var shadowShiftPt = [0, 0];
    var vectorOps = null, scratchDoc = null;

    function trim(s) { return String(s === null || s === undefined ? "" : s).replace(/^\s+|\s+$/g, ""); }
    function pad2(n) { return n < 10 ? "0" + n : "" + n; }
    function timestamp() { var d = new Date(); return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "-" + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()); }
    function nowMs() { return new Date().getTime(); }
    function stem(name) { return String(name).replace(/\.[^.]+$/, ""); }
    function fallbackMessage(e) {
        var msg = String(e && e.message ? e.message : e);
        if (e && typeof e.line !== "undefined") { msg += "（行 " + e.line + "）"; }
        return msg;
    }
    function snapshot(items) { var out = [], i; for (i = 0; i < items.length; i++) { out.push(items[i]); } return out; }
    function activateDoc(doc) { if (typeof doc.activate === "function") { doc.activate(); } else { app.activeDocument = doc; } }
    function selectItems(doc, items) {
        activateDoc(doc);
        doc.selection = null;
        try { doc.selection = items; if (!items.length || (doc.selection && doc.selection.length)) { return; } } catch (e) { }
        for (var i = 0; i < items.length; i++) { try { items[i].selected = true; } catch (e2) { } }
    }
    function normPath(p) {
        var s = String(p).replace(/\\/g, "/");
        try { s = decodeURI(s); } catch (e) { }
        return s.toLowerCase();
    }
    function docPath(doc) {
        try { return doc.fullName.fsName; } catch (e) { return ""; }
    }

    // ---------------- 偏好（记住上次路径/参数） ----------------
    function loadPrefs() {
        var out = {};
        try {
            if (PREFS_FILE.exists) {
                PREFS_FILE.encoding = "UTF-8";
                if (PREFS_FILE.open("r")) {
                    var text = PREFS_FILE.read(), lines = String(text || "").split(/\r?\n/), i, k;
                    PREFS_FILE.close();
                    for (i = 0; i < lines.length; i++) {
                        k = lines[i].indexOf("=");
                        if (k > 0) { out[lines[i].substring(0, k)] = lines[i].substring(k + 1); }
                    }
                }
            }
        } catch (e) { }
        return out;
    }
    function savePrefs(obj) {
        var lines = [], k;
        for (k in obj) { if (obj.hasOwnProperty(k)) { lines.push(k + "=" + String(obj[k])); } }
        try {
            PREFS_FILE.encoding = "UTF-8";
            if (PREFS_FILE.open("w")) { PREFS_FILE.write(lines.join("\n")); PREFS_FILE.close(); }
        } catch (e) { }
    }

    // ---------------- 加载矢量偏移/合并模块 ----------------
    function loadVectorOps() {
        if (vectorOps) { return vectorOps; }
        var file = new File(home.fsName + "/矢量运算.jsx");
        if (!file.exists) { throw Error("缺少 矢量运算.jsx，请保持插件文件夹完整"); }
        $.global.__ACRYLIC_VECTOR_OPS__ = null;
        $.evalFile(file);
        vectorOps = $.global.__ACRYLIC_VECTOR_OPS__;
        if (!vectorOps || typeof vectorOps.offset !== "function" || typeof vectorOps.unite !== "function") {
            throw Error("矢量运算模块加载失败");
        }
        return vectorOps;
    }

    // ---------------- 识别成品组 ----------------
    function hasRaster(item) {
        try {
            if (item.typename === "RasterItem" || item.typename === "PlacedItem") { return true; }
            if (item.typename === "GroupItem" || item.typename === "Layer") {
                var items = item.pageItems, i;
                for (i = 0; i < items.length; i++) { if (hasRaster(items[i])) { return true; } }
            }
        } catch (e) { }
        return false;
    }
    function countRasters(item) {
        var n = 0, i;
        try {
            if (item.typename === "RasterItem" || item.typename === "PlacedItem") { return 1; }
            if (item.typename === "GroupItem" || item.typename === "Layer") {
                for (i = 0; i < item.pageItems.length; i++) { n += countRasters(item.pageItems[i]); }
            }
        } catch (e) { }
        return n;
    }
    function hasPath(item) {
        try {
            if (item.typename === "PathItem") { return true; }
            if (item.typename === "CompoundPathItem") { return item.pathItems.length > 0; }
            if (item.typename === "GroupItem") {
                for (var i = 0; i < item.pageItems.length; i++) { if (hasPath(item.pageItems[i])) { return true; } }
            }
        } catch (e) { }
        return false;
    }
    function collectProducts(doc) {
        var layers = doc.layers, out = [], i, j, L, items, it;
        // 首选：图层顶层、名为「定制ID_...」且包含图片的组
        for (i = 0; i < layers.length; i++) {
            L = layers[i];
            if (!L.visible || L.name === CUT_LAYER_NAME) { continue; }
            items = L.pageItems;
            for (j = 0; j < items.length; j++) {
                it = items[j];
                if (it.parent !== L || it.typename !== "GroupItem" || !hasRaster(it)) { continue; }
                if (/^定制ID_/.test(it.name)) { out.push(it); }
            }
        }
        if (out.length) { return out; }
        // 备用：图层里只有一个图片主体的顶层组
        for (i = 0; i < layers.length; i++) {
            L = layers[i];
            if (!L.visible || L.name === CUT_LAYER_NAME) { continue; }
            items = L.pageItems;
            for (j = 0; j < items.length; j++) {
                it = items[j];
                if (it.parent !== L || it.typename !== "GroupItem" || !hasRaster(it)) { continue; }
                if (countRasters(it) === 1) { out.push(it); }
            }
        }
        return out;
    }
    function skuOf(group) {
        var name = String(group.name || "");
        var m = name.match(/\d{8,}/);
        if (m) { return m[0]; }
        return name.replace(/^定制ID_/, "").replace(/[\\\/:*?"<>|\s]+/g, "_") || "未命名";
    }

    // ---------------- 单个成品：图文栅格化 → 投影展开 → 偏移 → 合并 → 外轮廓 ----------------
    function resetScratch() {
        if (!scratchDoc) {
            scratchDoc = app.documents.add(DocumentColorSpace.RGB);
        }
        activateDoc(scratchDoc);
        while (scratchDoc.layers.length > 1) { scratchDoc.layers[0].remove(); }
        var L = scratchDoc.layers[0];
        L.locked = false; L.visible = true; L.name = "work";
        while (L.pageItems.length > 0) { L.pageItems[0].remove(); }
        scratchDoc.selection = null;
        return L;
    }
    function removeAllText(container) {
        var items = snapshot(container.pageItems), i;
        for (i = items.length - 1; i >= 0; i--) {
            try {
                if (items[i].typename === "TextFrame") { items[i].remove(); }
                else if (items[i].typename === "GroupItem") { removeAllText(items[i]); }
            } catch (e) { }
        }
    }
    // Illustrator 的 Drop Shadow 展开会附带一个固定的默认平移量；批量前实测一次，写刀线时抵消掉。
    function measureShadowShift() {
        var d = app.documents.add(DocumentColorSpace.RGB);
        try {
            activateDoc(d);
            var L = d.layers[0];
            var p = L.pathItems.rectangle(300, 100, 100, 100);
            var b0 = p.geometricBounds;
            p.applyEffect(DROP_SHADOW_EFFECT);
            selectItems(d, [p]);
            app.executeMenuCommand("expandStyle");
            app.redraw();
            var found = null;
            function scan(it) {
                if (found) { return; }
                try {
                    if (it.typename === "PathItem") {
                        var b = it.geometricBounds;
                        var w = b[2] - b[0], h = b[1] - b[3];
                        if (Math.abs(w - (b0[2] - b0[0])) < 0.01 && Math.abs(h - (b0[1] - b0[3])) < 0.01) {
                            var dx = (b[0] + b[2]) / 2 - (b0[0] + b0[2]) / 2;
                            var dy = (b[1] + b[3]) / 2 - (b0[1] + b0[3]) / 2;
                            if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) { found = [dx, dy]; }
                        }
                    } else if (it.typename === "GroupItem") {
                        for (var j = 0; j < it.pageItems.length; j++) { scan(it.pageItems[j]); }
                    }
                } catch (e) { }
            }
            for (var i = 0; i < L.pageItems.length; i++) { scan(L.pageItems[i]); }
            return found || [0, 0];
        } finally {
            try { d.close(SaveOptions.DONOTSAVECHANGES); } catch (e2) { }
        }
    }
    function pathArea(p) {
        var b = p.geometricBounds;
        return Math.max(0, (b[2] - b[0]) * (b[1] - b[3]));
    }
    // 每个独立轮廓块只保留最大外边界；同一复合路径里的内孔直接丢弃。
    function outerBlocksOf(items) {
        var blocks = [], holes = 0;
        function pushShape(item) {
            if (!item) { return; }
            try {
                if (item.typename === "PathItem") {
                    if (item.guides || item.clipping) { return; }
                    var b = item.geometricBounds;
                    blocks.push({ path: item, bounds: b, area: Math.max(0, (b[2] - b[0]) * (b[1] - b[3])) });
                    return;
                }
                if (item.typename === "CompoundPathItem") {
                    var ps = [], i, best = null, bestArea = -1, cp, a;
                    for (i = 0; i < item.pathItems.length; i++) {
                        cp = item.pathItems[i];
                        if (cp.guides || cp.clipping) { continue; }
                        ps.push(cp);
                        a = pathArea(cp);
                        if (a > bestArea) { bestArea = a; best = cp; }
                    }
                    if (best) {
                        blocks.push({ path: best, bounds: best.geometricBounds, area: bestArea });
                        if (ps.length > 1) { holes += ps.length - 1; }
                    }
                    return;
                }
                if (item.typename === "GroupItem") {
                    for (var j = 0; j < item.pageItems.length; j++) { pushShape(item.pageItems[j]); }
                }
            } catch (e) { }
        }
        for (var k = 0; k < items.length; k++) { pushShape(items[k]); }
        return { blocks: blocks, holes: holes };
    }
    function closestBlockPair(blocks) {
        var best = null, bestGap = -1e30, i, j;
        for (i = 0; i < blocks.length; i++) {
            for (j = i + 1; j < blocks.length; j++) {
                var bi = blocks[i].bounds, bj = blocks[j].bounds;
                var gapX = Math.max(bi[0], bj[0]) - Math.min(bi[2], bj[2]);
                var gapY = Math.max(bi[3], bj[3]) - Math.min(bi[1], bj[1]);
                // 取分离最明显/重叠最少的方向，在重叠区中线处从两个块的中心连线。
                if (gapY >= gapX) {
                    var loX = Math.max(bi[0], bj[0]), hiX = Math.min(bi[2], bj[2]);
                    var cx = hiX > loX ? (loX + hiX) / 2 : (bi[0] + bi[2] + bj[0] + bj[2]) / 4;
                    var cyA = (bi[1] + bi[3]) / 2, cyB = (bj[1] + bj[3]) / 2;
                    if (gapY > bestGap) {
                        bestGap = gapY;
                        best = { i: i, j: j, pA: [cx, cyA], pB: [cx, cyB], gap: gapY };
                    }
                } else {
                    var loY = Math.max(bi[3], bj[3]), hiY = Math.min(bi[1], bj[1]);
                    var cy = hiY > loY ? (loY + hiY) / 2 : (bi[1] + bi[3] + bj[1] + bj[3]) / 4;
                    var cxA = (bi[0] + bi[2]) / 2, cxB = (bj[0] + bj[2]) / 2;
                    if (gapX > bestGap) {
                        bestGap = gapX;
                        best = { i: i, j: j, pA: [cxA, cy], pB: [cxB, cy], gap: gapX };
                    }
                }
            }
        }
        return best;
    }
    function cloneSolidPath(layer, src) {
        var pts = src.pathPoints, anchors = [], i;
        for (i = 0; i < pts.length; i++) { anchors.push([Number(pts[i].anchor[0]), Number(pts[i].anchor[1])]); }
        var p = layer.pathItems.add();
        p.setEntirePath(anchors);
        var np = p.pathPoints;
        for (i = 0; i < pts.length; i++) {
            try { np[i].leftDirection = [Number(pts[i].leftDirection[0]), Number(pts[i].leftDirection[1])]; } catch (e) { }
            try { np[i].rightDirection = [Number(pts[i].rightDirection[0]), Number(pts[i].rightDirection[1])]; } catch (e2) { }
            try { np[i].pointType = pts[i].pointType; } catch (e3) { }
        }
        p.closed = true;
        p.filled = true;
        p.stroked = false;
        var black = new RGBColor(); black.red = 0; black.green = 0; black.blue = 0;
        p.fillColor = black;
        return p;
    }
    // 在两个独立轮廓的最近点之间补一条圆头连接桥，再与外轮廓合并成一个整体。
    function buildCapsulePath(layer, pA, pB, widthPt) {
        var dx = pB[0] - pA[0], dy = pB[1] - pA[1];
        var len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.0001) { dx = 0; dy = -1; len = 1; }
        var ux = dx / len, uy = dy / len;
        var overlap = widthPt * 0.75;
        var a = [pA[0] - ux * overlap, pA[1] - uy * overlap];
        var b = [pB[0] + ux * overlap, pB[1] + uy * overlap];
        var r = widthPt / 2;
        var baseAng = Math.atan2(uy, ux);
        var seg = 6, pts = [], i, ang;
        for (i = 0; i <= seg; i++) {
            ang = baseAng - Math.PI / 2 + Math.PI * i / seg;
            pts.push([b[0] + Math.cos(ang) * r, b[1] + Math.sin(ang) * r]);
        }
        for (i = 0; i <= seg; i++) {
            ang = baseAng + Math.PI / 2 + Math.PI * i / seg;
            pts.push([a[0] + Math.cos(ang) * r, a[1] + Math.sin(ang) * r]);
        }
        var path = layer.pathItems.add();
        path.setEntirePath(pts);
        path.closed = true;
        path.filled = true;
        path.stroked = false;
        var black = new RGBColor(); black.red = 0; black.green = 0; black.blue = 0;
        path.fillColor = black;
        return path;
    }
    function traceGroup(sourceDoc, group, cfg, progress) {
        var layer = resetScratch();
        var dup = group.duplicate(layer, ElementPlacement.PLACEATEND);
        if (cfg.scope === "imageOnly") { removeAllText(dup); }
        app.redraw();
        if (cfg.scope === "imageOnly" && !hasRaster(dup)) { throw Error("组里没有找到图片"); }
        var gb = dup.geometricBounds;
        var dupCenter = [(gb[0] + gb[2]) / 2, (gb[1] + gb[3]) / 2];
        var pad = 3 * mm;
        var rect = [gb[0] - pad, gb[1] + pad, gb[2] + pad, gb[3] - pad];
        scratchDoc.artboards[0].artboardRect = rect;
        activateDoc(scratchDoc);

        var opt = new RasterizeOptions();
        opt.transparency = true;
        opt.resolution = 300;
        opt.antiAliasingMethod = AntiAliasingMethod.ARTOPTIMIZED;
        opt.padding = 2;
        var raster = scratchDoc.rasterize(dup, rect, opt);
        app.redraw();
        if (!raster) { throw Error("图文栅格化失败（未返回位图）"); }

        var shadow = raster.duplicate(layer, ElementPlacement.PLACEATEND);
        shadow.opacity = 100;
        shadow.applyEffect(DROP_SHADOW_EFFECT);
        selectItems(scratchDoc, [shadow]);
        if (progress) { progress("展开投影轮廓"); }
        app.executeMenuCommand("expandStyle");
        app.redraw();

        while (scratchDoc.rasterItems.length > 0) { scratchDoc.rasterItems[0].remove(); }
        while (scratchDoc.textFrames.length > 0) { scratchDoc.textFrames[0].remove(); }
        app.redraw();

        var top = [], i, it;
        for (i = 0; i < layer.pageItems.length; i++) {
            it = layer.pageItems[i];
            if (it.parent === layer && hasPath(it)) { top.push(it); }
        }
        if (!top.length) { throw Error("投影展开后没有生成轮廓路径"); }

        selectItems(scratchDoc, top);
        if (progress) { progress("巡边偏移 " + cfg.offsetMM + "mm"); }
        var offsetItems = vectorOps.offset(scratchDoc, Number(cfg.offsetMM), { onStage: function (text) { if (progress) { progress(text); } } });
        if (!offsetItems || !offsetItems.length) { throw Error("偏移后没有生成轮廓"); }

        selectItems(scratchDoc, offsetItems);
        if (progress) { progress("合并图文整体外轮廓"); }
        var united = vectorOps.unite(scratchDoc, { onStage: function (text) { if (progress) { progress(text); } } });
        app.redraw();

        var blockInfo = outerBlocksOf(united);
        var initialBlocks = blockInfo.blocks.length;
        var holesDropped = blockInfo.holes;
        var bridges = 0;
        if (!initialBlocks) { throw Error("合并后没有可用外轮廓"); }

        // 图片与文字之间如果还隔着缝，自动补一条圆头连接桥把分块合成一个整体。
        var guard = 0;
        while (blockInfo.blocks.length > 1 && guard < 8) {
            guard++;
            var pair = closestBlockPair(blockInfo.blocks);
            if (!pair) { break; }
            var bridgeWidth = Math.max(2 * Math.abs(Number(cfg.offsetMM)) * mm, 4 * mm);
            var bridge = buildCapsulePath(layer, pair.pA, pair.pB, bridgeWidth);
            var sel = [], si;
            for (si = 0; si < blockInfo.blocks.length; si++) { sel.push(cloneSolidPath(layer, blockInfo.blocks[si].path)); }
            sel.push(bridge);
            selectItems(scratchDoc, sel);
            if (progress) { progress("连接分开的轮廓块 " + (bridges + 1)); }
            var merged2 = vectorOps.unite(scratchDoc, { onStage: function (text) { if (progress) { progress(text); } } });
            app.redraw();
            var info2 = outerBlocksOf(merged2);
            bridges++;
            holesDropped += info2.holes;
            if (!info2.blocks.length || info2.blocks.length >= blockInfo.blocks.length) {
                if (info2.blocks.length) { blockInfo = info2; }
                break;
            }
            blockInfo = info2;
        }

        var manualFix = blockInfo.blocks.length > 1;
        var best = null;
        if (manualFix) {
            var bestArea = -1;
            for (i = 0; i < blockInfo.blocks.length; i++) {
                if (blockInfo.blocks[i].area > bestArea) { bestArea = blockInfo.blocks[i].area; best = blockInfo.blocks[i].path; }
            }
        } else {
            best = blockInfo.blocks[0].path;
        }
        if (!best) { throw Error("合并后没有可用外轮廓"); }

        var nodes = [], pts = best.pathPoints;
        for (i = 0; i < pts.length; i++) {
            nodes.push({
                anchor: [Number(pts[i].anchor[0]), Number(pts[i].anchor[1])],
                left: [Number(pts[i].leftDirection[0]), Number(pts[i].leftDirection[1])],
                right: [Number(pts[i].rightDirection[0]), Number(pts[i].rightDirection[1])],
                type: pts[i].pointType
            });
        }
        var cb = best.geometricBounds;
        var cutCenter = [(cb[0] + cb[2]) / 2, (cb[1] + cb[3]) / 2];
        var cutLongestPt = Math.max(cb[2] - cb[0], cb[1] - cb[3]);

        // 在成品实际尺寸下做 +3mm → -3mm 圆角偏移，只保留 -3mm 结果。
        var closeTargetPt = Number(cfg.targetMM) > 0 ? Number(cfg.targetMM) * mm : 0;
        var closeScale = (cfg.autoFit && closeTargetPt > 0) ? closeTargetPt / cutLongestPt : 1;
        if (!isFinite(closeScale) || closeScale <= 0) { closeScale = 1; }
        var closed = applyClosingOffsets(layer, nodes, cutCenter, closeScale, progress);
        var invClose = 1 / closeScale;
        var j;
        for (j = 0; j < closed.nodes.length; j++) {
            closed.nodes[j].anchor = [cutCenter[0] + (closed.nodes[j].anchor[0] - cutCenter[0]) * invClose, cutCenter[1] + (closed.nodes[j].anchor[1] - cutCenter[1]) * invClose];
            closed.nodes[j].left = [cutCenter[0] + (closed.nodes[j].left[0] - cutCenter[0]) * invClose, cutCenter[1] + (closed.nodes[j].left[1] - cutCenter[1]) * invClose];
            closed.nodes[j].right = [cutCenter[0] + (closed.nodes[j].right[0] - cutCenter[0]) * invClose, cutCenter[1] + (closed.nodes[j].right[1] - cutCenter[1]) * invClose];
        }
        nodes = closed.nodes;
        cb = [
            cutCenter[0] + (closed.bounds[0] - cutCenter[0]) * invClose,
            cutCenter[1] + (closed.bounds[1] - cutCenter[1]) * invClose,
            cutCenter[0] + (closed.bounds[2] - cutCenter[0]) * invClose,
            cutCenter[1] + (closed.bounds[3] - cutCenter[1]) * invClose
        ];
        cutCenter = [(cb[0] + cb[2]) / 2, (cb[1] + cb[3]) / 2];
        cutLongestPt = Math.max(cb[2] - cb[0], cb[1] - cb[3]);
        var cutW = cb[2] - cb[0], cutH = cb[1] - cb[3];

        // 实测 Drop Shadow 展开默认平移量；先从轮廓中心扣除，避免把阴影偏移当成位置差。
        var alignedDelta = [
            cutCenter[0] - shadowShiftPt[0] - dupCenter[0],
            cutCenter[1] - shadowShiftPt[1] - dupCenter[1]
        ];
        return {
            nodes: nodes,
            cutCenter: cutCenter,
            delta: alignedDelta,
            cutLongestPt: cutLongestPt,
            cutW: cutW,
            cutH: cutH,
            blocksInitial: initialBlocks,
            blocksFinal: blockInfo.blocks.length,
            bridged: initialBlocks > 1 && blockInfo.blocks.length === 1,
            manualFix: manualFix,
            holesDropped: holesDropped
        };
    }

    // ---------------- 写入刀线路径 ----------------
    function writeCutline(layer, name, nodes, cutCenter, scale, targetCenter) {
        var anchors = [], i, tx;
        function mapPoint(a) {
            return [targetCenter[0] + (a[0] - cutCenter[0]) * scale, targetCenter[1] + (a[1] - cutCenter[1]) * scale];
        }
        for (i = 0; i < nodes.length; i++) { anchors.push(mapPoint(nodes[i].anchor)); }
        var path = layer.pathItems.add();
        path.setEntirePath(anchors);
        var pts = path.pathPoints;
        for (i = 0; i < nodes.length; i++) {
            pts[i].leftDirection = mapPoint(nodes[i].left);
            pts[i].rightDirection = mapPoint(nodes[i].right);
            try { pts[i].pointType = nodes[i].type; } catch (e) { }
        }
        path.closed = true;
        path.filled = false;
        path.stroked = true;
        path.strokeWidth = 1;
        var black = new RGBColor(); black.red = 0; black.green = 0; black.blue = 0;
        path.strokeColor = black;
        try { path.strokeJoin = StrokeJoin.ROUNDENDJOIN; } catch (e2) { }
        try { path.name = name; } catch (e3) { }
        return path;
    }
    function buildFilledPathFromNodes(layer, nodes, pivot, scale) {
        function mapPoint(a) { return [pivot[0] + (a[0] - pivot[0]) * scale, pivot[1] + (a[1] - pivot[1]) * scale]; }
        var anchors = [], i;
        for (i = 0; i < nodes.length; i++) { anchors.push(mapPoint(nodes[i].anchor)); }
        var path = layer.pathItems.add();
        path.setEntirePath(anchors);
        var pts = path.pathPoints;
        for (i = 0; i < nodes.length; i++) {
            pts[i].leftDirection = mapPoint(nodes[i].left);
            pts[i].rightDirection = mapPoint(nodes[i].right);
            try { pts[i].pointType = nodes[i].type; } catch (e) { }
        }
        path.closed = true;
        path.filled = true;
        path.stroked = false;
        var black = new RGBColor(); black.red = 0; black.green = 0; black.blue = 0;
        path.fillColor = black;
        return path;
    }
    // 最终修形：在成品实际尺寸下做 +3mm、再 -3mm 的圆角偏移，只取 -3mm 结果，其他路径不写入成品。
    function applyClosingOffsets(layer, nodes, pivot, scale, progress) {
        var base = buildFilledPathFromNodes(layer, nodes, pivot, scale);
        selectItems(scratchDoc, [base]);
        if (progress) { progress("最终修形：正向偏移 +3mm（圆角）"); }
        var plusItems = vectorOps.offset(scratchDoc, 3, { onStage: function (text) { if (progress) { progress(text); } } });
        var plusInfo = outerBlocksOf(plusItems);
        if (!plusInfo.blocks.length) { throw Error("正向偏移 3mm 未生成轮廓"); }
        var plusBlock = plusInfo.blocks[0];
        for (var i = 1; i < plusInfo.blocks.length; i++) {
            if (plusInfo.blocks[i].area > plusBlock.area) { plusBlock = plusInfo.blocks[i]; }
        }
        var plusPath = cloneSolidPath(layer, plusBlock.path);
        selectItems(scratchDoc, [plusPath]);
        if (progress) { progress("最终修形：负向偏移 -3mm（圆角）"); }
        var minusItems = vectorOps.offset(scratchDoc, -3, { onStage: function (text) { if (progress) { progress(text); } } });
        var minusInfo = outerBlocksOf(minusItems);
        if (!minusInfo.blocks.length) { throw Error("负向偏移 -3mm 未生成轮廓"); }
        var finalBlock = minusInfo.blocks[0];
        for (i = 1; i < minusInfo.blocks.length; i++) {
            if (minusInfo.blocks[i].area > finalBlock.area) { finalBlock = minusInfo.blocks[i]; }
        }
        var pts = finalBlock.path.pathPoints, outNodes = [];
        for (i = 0; i < pts.length; i++) {
            outNodes.push({
                anchor: [Number(pts[i].anchor[0]), Number(pts[i].anchor[1])],
                left: [Number(pts[i].leftDirection[0]), Number(pts[i].leftDirection[1])],
                right: [Number(pts[i].rightDirection[0]), Number(pts[i].rightDirection[1])],
                type: pts[i].pointType
            });
        }
        return { nodes: outNodes, bounds: finalBlock.path.geometricBounds, blocks: minusInfo.blocks.length };
    }

    // ---------------- 最终成品文字转曲（创建轮廓） ----------------
    // 厂家电脑不一定装有我们用的字体，活字直接发过去会因缺字体变形；保存带刀线 AI 前把所有文字变成矢量路径。
    function outlineAllText(doc) {
        var converted = 0, removedBlank = 0, failed = [], list = [];
        try { list = snapshot(doc.textFrames); } catch (eList) { list = []; }
        for (var i = list.length - 1; i >= 0; i--) {
            var tf = list[i], contents = "", tfName = "";
            try { contents = String(tf.contents || ""); } catch (eContents) { contents = ""; }
            try { tfName = String(tf.name || ""); } catch (eTfName) { tfName = ""; }
            if (!trim(contents)) {
                try { tf.remove(); removedBlank++; } catch (eBlank) { }
                continue;
            }
            var label = contents.length > 12 ? contents.substring(0, 12) + "…" : contents;
            try {
                var beforeCount = doc.textFrames.length;
                try { if (tf.layer && tf.layer.locked) { tf.layer.locked = false; } } catch (eLayer) { }
                try { tf.locked = false; } catch (eLocked) { }
                try { tf.hidden = false; } catch (eHidden) { }
                var outlined = tf.createOutline();
                if (outlined && doc.textFrames.length < beforeCount) {
                    try { if (tfName) { outlined.name = tfName; } } catch (eName) { }
                    converted++;
                } else {
                    failed.push(label);
                }
            } catch (eOutline) {
                failed.push(label + "（" + fallbackMessage(eOutline) + "）");
            }
        }
        var remaining = 0;
        try { remaining = doc.textFrames.length; } catch (eRem) { }
        return { converted: converted, removedBlank: removedBlank, remaining: remaining, failed: failed };
    }

    function buildSummary(res) {
        var msg = "完成：成功 " + res.success + "，失败 " + res.failed + "，共 " + res.total + " 组。";
        if (res.cutAi) { msg += "\n带刀线AI（唯一输出）：" + res.cutAi; }
        if (res.cutAi) { msg += "\n文字已全部转曲（创建轮廓）：" + (res.outlinedText || 0) + " 处，成品不含活字，厂家无需安装字体。"; }
        if (res.closedInput) { msg += "\n已自动关闭保存好的输出文档，释放内存，下一轮更顺畅。"; }
        if (res.failures && res.failures.length) {
            msg += "\n失败项：";
            for (var i = 0; i < res.failures.length && i < 8; i++) { msg += "\n  " + res.failures[i].sourceName + "：" + res.failures[i].reason; }
            if (res.failures.length > 8) { msg += "\n  ……其余 " + (res.failures.length - 8) + " 项未列出"; }
        }
        return msg;
    }

    // ---------------- 解析输入文档 ----------------
    function resolveInputDoc(aiPath, activeBefore) {
        var f = new File(aiPath);
        if (!f.exists) { throw Error("AI 文件不存在：" + aiPath); }
        if (activeBefore && activeBefore.typename === "Document") {
            var ap = docPath(activeBefore);
            if (ap && normPath(ap) === normPath(f.fsName)) { return activeBefore; }
        }
        return app.open(f);
    }

    // ---------------- 批量执行 ----------------
    function createOutlineState(cfg, hooks) {
        hooks = hooks || {};
        var st = { cfg: cfg, hooks: hooks, results: [], failures: [], groups: [], idx: 0, total: 0, scratchClosed: false, uiRestored: false };
        st.progress = hooks.onProgress || function () { };
        st.oldLevel = app.userInteractionLevel;
        loadVectorOps();
        var activeBefore = null;
        try { activeBefore = app.activeDocument; } catch (ignActiveBefore) { }
        st.activeBefore = activeBefore;
        st.inputDoc = resolveInputDoc(cfg.aiPath, activeBefore);
        st.openedInput = (activeBefore === null || activeBefore === undefined || st.inputDoc !== activeBefore);
        activateDoc(st.inputDoc);

        var outFolder = new Folder(cfg.outDir);
        if (!outFolder.exists && !outFolder.create()) { throw Error("无法创建输出文件夹：" + outFolder.fsName); }
        st.outFolder = outFolder;
        st.groups = collectProducts(st.inputDoc);
        if (!st.groups.length) { throw Error("AI 里没有找到配字成品组（应为图层顶层、名称以「定制ID_」开头的图文组）。"); }
        st.total = st.groups.length;

        app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
        if (scratchDoc) { try { scratchDoc.close(SaveOptions.DONOTSAVECHANGES); } catch (closeErr) { } scratchDoc = null; }
        scratchDoc = app.documents.add(DocumentColorSpace.RGB);
        st.progress("检测投影展开基准偏移…");
        shadowShiftPt = measureShadowShift();
        return st;
    }

    function processOutlineGroup(st, i) {
        var cfg = st.cfg, total = st.total;
        var g = st.groups[i], sku = skuOf(g), t0 = nowMs(), res = null, targetPt;
        st.progress("正在处理 " + (i + 1) + "/" + total + "：" + sku + " · 准备中");
        try {
            res = traceGroup(st.inputDoc, g, cfg, (function (idx, currentName) {
                return function (text) { st.progress("正在处理 " + (idx + 1) + "/" + total + "：" + currentName + " · " + text); };
            })(i, sku));
            var sb = g.geometricBounds;
            res.group = g;
            res.sku = sku;
            res.sourceName = String(g.name);
            res.ms = nowMs() - t0;
            res.sourceLongestMM = Math.max(sb[2] - sb[0], sb[1] - sb[3]) * 25.4 / 72;
            targetPt = Number(cfg.targetMM) > 0 ? Number(cfg.targetMM) * mm : 0;
            res.scale = 1;
            if (cfg.autoFit && targetPt > 0) {
                res.scale = targetPt / res.cutLongestPt;
                if (!isFinite(res.scale) || res.scale < 0.2 || res.scale > 5) {
                    throw Error("轮廓最长边 " + (res.cutLongestPt * 25.4 / 72).toFixed(2) + "mm 与目标差距过大，已停止此项");
                }
            }
            st.results.push(res);
        } catch (itemErr) {
            st.failures.push({ sku: sku, sourceName: String(g.name), reason: fallbackMessage(itemErr), ms: nowMs() - t0 });
        }
    }

    function finishOutline(st) {
        var cfg = st.cfg, inputDoc = st.inputDoc, results = st.results, failures = st.failures, total = st.total;
        var progress = st.progress, cutAiFile = null, i, res, outlinedText = 0;
        var ts = timestamp(), base = stem(inputDoc.name);
        if (results.length) {
            progress("正在写入刀线并另存 AI…");
            activateDoc(inputDoc);
            try { inputDoc.layers.getByName(CUT_LAYER_NAME).remove(); } catch (ignoreRemove) { }
            var cutLayer = inputDoc.layers.add();
            cutLayer.name = CUT_LAYER_NAME;
            inputDoc.activeLayer = cutLayer;
            for (i = 0; i < results.length; i++) {
                res = results[i];
                if (Math.abs(res.scale - 1) > 0.000001) {
                    res.group.resize(res.scale * 100, res.scale * 100, true, true, true, true, res.scale * 100, Transformation.CENTER);
                }
                var gb2 = res.group.geometricBounds;
                var gc = [(gb2[0] + gb2[2]) / 2, (gb2[1] + gb2[3]) / 2];
                var targetCenter = [gc[0] + res.delta[0] * res.scale, gc[1] + res.delta[1] * res.scale];
                res.path = writeCutline(cutLayer, "刀线_" + res.sku, res.nodes, res.cutCenter, res.scale, targetCenter);
                res.finalCenter = targetCenter;
                res.bounds = res.path.geometricBounds;
            }
            progress("正在把文字转曲（创建轮廓）…");
            var outlineInfo = outlineAllText(inputDoc);
            if (outlineInfo.remaining > 0) {
                var failDetail = "";
                if (outlineInfo.failed && outlineInfo.failed.length) { failDetail = "：" + outlineInfo.failed.slice(0, 5).join("、"); }
                throw Error("文字转曲未完成，仍有 " + outlineInfo.remaining + " 处活字，已停止保存以免厂家缺字体" + failDetail);
            }
            outlinedText = outlineInfo.converted;
            inputDoc.selection = null;
            app.redraw();
            var saveOpt = new IllustratorSaveOptions();
            saveOpt.pdfCompatible = true;
            saveOpt.embedLinkedFiles = true;
            cutAiFile = new File(st.outFolder.fsName + "/" + base + "_带刀线_" + ts + ".ai");
            inputDoc.saveAs(cutAiFile, saveOpt);
            activateDoc(inputDoc);
        }
        var out = {
            ok: true, total: total, success: results.length, failed: failures.length,
            cutAi: cutAiFile ? cutAiFile.fsName : "",
            outlinedText: outlinedText,
            outDir: st.outFolder.fsName, failures: failures
        };
        // 保存成功后关闭本次写入的输出文档，释放文档内存，避免 80MB+ 的 AI 每轮都留在 Illustrator 里叠加
        var closedInput = false;
        if (cutAiFile) {
            try {
                try { inputDoc.selection = null; } catch (ignOutlineSel) { }
                inputDoc.close(SaveOptions.DONOTSAVECHANGES);
                closedInput = true;
                st.inputDoc = null;
            } catch (closeInputErr) { }
            try { if (st.activeBefore && st.activeBefore !== inputDoc && st.activeBefore.typename === "Document") { app.activeDocument = st.activeBefore; } } catch (ignActPrevAfterSave) { }
        }
        out.closedInput = closedInput;
        out.summary = buildSummary(out);
        return out;
    }

    function cleanupOutlineScratch(st) {
        if (!st || st.scratchClosed) { return; }
        st.scratchClosed = true;
        try { if (scratchDoc) { scratchDoc.close(SaveOptions.DONOTSAVECHANGES); scratchDoc = null; } } catch (closeScratch) { }
    }
    function restoreOutlineUI(st) {
        if (!st || st.uiRestored) { return; }
        st.uiRestored = true;
        try { if (st.oldLevel !== null && st.oldLevel !== undefined) { app.userInteractionLevel = st.oldLevel; } } catch (restoreErr) { }
    }
    function abortOutlineState(st) {
        cleanupOutlineScratch(st);
        restoreOutlineUI(st);
        try {
            if (st && st.openedInput && st.inputDoc) { st.inputDoc.close(SaveOptions.DONOTSAVECHANGES); }
        } catch (closeOpenedInput) { }
        try { if (st && st.activeBefore && st.activeBefore !== st.inputDoc) { app.activeDocument = st.activeBefore; } } catch (activatePrev) { }
    }

    function runBatch(cfg, hooks) {
        hooks = hooks || {};
        var st = createOutlineState(cfg, hooks);
        try {
            for (var i = 0; i < st.total; i++) { processOutlineGroup(st, i); }
            return finishOutline(st);
        } finally {
            cleanupOutlineScratch(st);
            restoreOutlineUI(st);
        }
    }

    function prepareOutline(cfg) {
        var hooks = {
            onProgress: function (text) {
                try { if ($.global.__FRIDGE_OUTLINE_PROGRESS) { $.global.__FRIDGE_OUTLINE_PROGRESS(text); } } catch (ignOutlineProg) { }
            }
        };
        var beforeDocs = [], beforeActive = null, beforeLevel = null, i;
        try { for (i = 0; i < app.documents.length; i++) { beforeDocs.push(app.documents[i]); } } catch (ignBDocs) { }
        try { beforeActive = app.activeDocument; } catch (ignBActive) { }
        try { beforeLevel = app.userInteractionLevel; } catch (ignBLevel) { }
        var st = null;
        try {
            st = createOutlineState(cfg, hooks);
        } catch (ePrep) {
            try {
                for (i = app.documents.length - 1; i >= 0; i--) {
                    var dd = app.documents[i], wasOld = false;
                    for (var bj = 0; bj < beforeDocs.length; bj++) { if (beforeDocs[bj] === dd) { wasOld = true; break; } }
                    if (!wasOld) { try { dd.close(SaveOptions.DONOTSAVECHANGES); } catch (ignCloseNew) { } }
                }
            } catch (ignCleanPrep) { }
            try { if (beforeActive && beforeActive.typename === "Document") { app.activeDocument = beforeActive; } } catch (ignActPrep) { }
            try { if (beforeLevel !== null && beforeLevel !== undefined) { app.userInteractionLevel = beforeLevel; } } catch (ignLvlPrep) { }
            throw ePrep;
        }
        $.global.__FRIDGE_OUTLINE_STATE = st;
        $.global.__FRIDGE_OUTLINE_CANCEL = false;
        $.global.__FRIDGE_OUTLINE_JOB_RESULT = "";
        try { if ($.global.__FRIDGE_OUTLINE_PROGRESS) { $.global.__FRIDGE_OUTLINE_PROGRESS("正在准备轮廓刀版任务…"); } } catch (ignPrepProg) { }
    }
    function cancelOutlineState(st) {
        abortOutlineState(st);
        $.global.__FRIDGE_OUTLINE_STATE = null;
        $.global.__FRIDGE_OUTLINE_JOB_RESULT = "CANCELLED";
    }
    function stepOutline() {
        var st = $.global.__FRIDGE_OUTLINE_STATE;
        if (!st) { return "DONE"; }
        if ($.global.__FRIDGE_OUTLINE_CANCEL) { cancelOutlineState(st); return "CANCELLED"; }
        try {
            if (st.idx < st.total) {
                st.progress("正在处理 " + (st.idx + 1) + "/" + st.total + "：" + skuOf(st.groups[st.idx]) + " · 准备中");
                processOutlineGroup(st, st.idx);
                st.idx++;
                if ($.global.__FRIDGE_OUTLINE_CANCEL) { cancelOutlineState(st); return "CANCELLED"; }
                return "WORK";
            }
            st.progress("正在写入刀线并另存 AI…");
            var r = finishOutline(st);
            cleanupOutlineScratch(st);
            restoreOutlineUI(st);
            $.global.__FRIDGE_OUTLINE_JOB_RESULT = r.ok ? ("OK\n" + r.summary) : ("FAILED\n" + r.summary);
            $.global.__FRIDGE_OUTLINE_STATE = null;
            return "DONE";
        } catch (e) {
            abortOutlineState(st);
            $.global.__FRIDGE_OUTLINE_STATE = null;
            $.global.__FRIDGE_OUTLINE_JOB_RESULT = "ERR " + fallbackMessage(e);
            return "ERR";
        }
    }

    $.global.__FRIDGE_OUTLINE_PREPARE = prepareOutline;
    $.global.__FRIDGE_OUTLINE_STEP = stepOutline;

    // ---------------- 测试入口 ----------------
    // 只有后台任务刚设置的静默标记才生效（带时间戳，10 秒内）；旧的残留标记不会再把正常启动挡掉
    var outlineSilentRun = false;
    try {
        if ($.global.__FRIDGE_OUTLINE_SILENT) {
            var outlineSilentAt = Number($.global.__FRIDGE_OUTLINE_SILENT_AT || 0);
            outlineSilentRun = outlineSilentAt > 0 && (new Date().getTime() - outlineSilentAt < 10000);
        }
    } catch (ignoreSilent) { }
    $.global.__FRIDGE_OUTLINE_SILENT = false;
    $.global.__FRIDGE_OUTLINE_SILENT_AT = 0;
    if (outlineSilentRun) {
        $.global.__FRIDGE_OUTLINE_RUN = function (cfg) {
            try {
                var hooks = {
                    onProgress: function (text) {
                        try { if ($.global.__FRIDGE_OUTLINE_PROGRESS) { $.global.__FRIDGE_OUTLINE_PROGRESS(text); } } catch (ignOutlineProg) { }
                    }
                };
                var r = runBatch(cfg, hooks);
                return r.ok ? ("OK\n" + r.summary) : ("FAILED\n" + r.summary);
            } catch (e) { return "ERR " + fallbackMessage(e); }
        };
        return;
    }

    function launchOutlineHostWindow() {
        var tempDir = Folder.temp;
        var stamp = new Date().getTime() + "_" + Math.floor(Math.random() * 1000000);
        var bootJsx = new File(tempDir.fsName + "/FridgeOutlineHost_" + stamp + ".jsx");
        var bootVbs = new File(tempDir.fsName + "/FridgeOutlineHost_" + stamp + ".vbs");
        var selfPath = new File($.fileName).fsName.replace(/\\/g, "/");
        var jsCode = "$.global.__FRIDGE_OUTLINE_HOST_BOOT = true;\ntry {\n    $.evalFile(new File(\"" + selfPath.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + "\"));\n} finally {\n    $.global.__FRIDGE_OUTLINE_HOST_BOOT = false;\n}\n";
        bootJsx.encoding = "UTF-8";
        if (!bootJsx.open("w")) { throw Error("无法写入界面启动文件。"); }
        try { bootJsx.write(jsCode); } finally { bootJsx.close(); }
        var vbsCode = "Option Explicit\r\nOn Error Resume Next\r\nDim app, fso\r\nSet app = CreateObject(\"Illustrator.Application\")\r\nIf Err.Number = 0 Then\r\n  app.DoJavaScriptFile \"" + String(bootJsx.fsName).replace(/"/g, '""') + "\"\r\nEnd If\r\nSet fso = CreateObject(\"Scripting.FileSystemObject\")\r\nfso.DeleteFile \"" + String(bootJsx.fsName).replace(/"/g, '""') + "\", True\r\nfso.DeleteFile WScript.ScriptFullName, True\r\n";
        bootVbs.encoding = "UTF-8";
        if (!bootVbs.open("w")) { throw Error("无法写入界面启动脚本。"); }
        try { bootVbs.write(vbsCode); } finally { bootVbs.close(); }
        var launched = false;
        try { launched = bootVbs.execute(); } catch (eLaunch) { launched = false; }
        if (!launched) { throw Error("无法启动插件窗口宿主进程。"); }
    }
    // 拖入 Illustrator 时脚本在临时引擎中运行，非模态面板会在脚本返回后被销毁；交给 COM 主引擎打开并常驻
    if (!$.global.__FRIDGE_OUTLINE_HOST_BOOT) {
        try { $.global.__FRIDGE_OUTLINE_HOST_BOOT = false; } catch (ignHB0) { }
        try { launchOutlineHostWindow(); } catch (eHost) { alert("插件启动失败：" + fallbackMessage(eHost)); }
        return;
    }
    $.global.__FRIDGE_OUTLINE_HOST_BOOT = false;

    // ---------------- 原生文件夹选择框（默认打开当前输入框里的路径） ----------------
    function pickFolderDialog(title, startDir) {
        var dir = new Folder(Folder.temp.fsName + "/FridgePick_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000000));
        if (!dir.create()) { throw Error("无法创建临时目录。"); }
        function psq(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
        function vbq(s) { return String(s).replace(/"/g, '""'); }
        function readOut(path) { var rf = new File(path); rf.encoding = "UTF-8"; if (!rf.open("r")) { return ""; } try { return rf.read(); } finally { rf.close(); } }
        function clean(d) {
            try {
                var list = d.getFiles();
                if (list) { for (var i = 0; i < list.length; i++) { try { if (list[i] instanceof Folder) { clean(list[i]); } else { list[i].remove(); } } catch (ignRm) { } } }
                d.remove();
            } catch (ignRmDir) { }
        }
        var resultFile = new File(dir.fsName + "/result.txt");
        var doneFile = new File(dir.fsName + "/done");
        var start = trim(startDir || "");
        var lines = [
            "$ErrorActionPreference = 'Stop'",
            "Add-Type -AssemblyName System.Windows.Forms",
            "Add-Type -AssemblyName System.Drawing",
            "$owner = New-Object System.Windows.Forms.Form",
            "$owner.TopMost = $true",
            "$owner.ShowInTaskbar = $false",
            "$owner.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None",
            "$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual",
            "$pt = [System.Windows.Forms.Cursor]::Position",
            "$owner.Location = New-Object System.Drawing.Point($pt.X, $pt.Y)",
            "$owner.Size = New-Object System.Drawing.Size(1, 1)",
            "$owner.Show()",
            "$d = New-Object System.Windows.Forms.FolderBrowserDialog",
            "$d.Description = " + psq(title),
            "$d.ShowNewFolderButton = $true",
            "$start = (" + psq(start) + ").Trim().Replace('/', '\\')",
            "if ($start -and (Test-Path -LiteralPath $start)) { $d.SelectedPath = $start }",
            "$r = $d.ShowDialog($owner)",
            "$owner.Close()",
            "$val = ''",
            "if ($r -eq [System.Windows.Forms.DialogResult]::OK) { $val = $d.SelectedPath }",
            "[System.IO.File]::WriteAllText(" + psq(resultFile.fsName) + ", $val, (New-Object System.Text.UTF8Encoding($false)))"
        ];
        var psFile = new File(dir.fsName + "/pick.ps1"); psFile.encoding = "UTF-8";
        if (!psFile.open("w")) { clean(dir); throw Error("无法创建文件夹选择脚本。"); }
        psFile.write("\uFEFF" + lines.join("\r\n")); psFile.close();
        var vbsFile = new File(dir.fsName + "/launch.vbs"); vbsFile.encoding = "UTF-8";
        if (!vbsFile.open("w")) { clean(dir); throw Error("无法创建文件夹选择启动器。"); }
        vbsFile.write("Option Explicit\r\nOn Error Resume Next\r\nDim ws, fso, f\r\nSet ws = CreateObject(\"WScript.Shell\")\r\nws.Run \"powershell.exe -NoLogo -NoProfile -NonInteractive -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File \"\"" + vbq(psFile.fsName) + "\"\"\", 0, True\r\nSet fso = CreateObject(\"Scripting.FileSystemObject\")\r\nSet f = fso.CreateTextFile(\"" + vbq(doneFile.fsName) + "\", True)\r\nf.Close\r\n");
        vbsFile.close();
        var launched = false;
        try { launched = vbsFile.execute(); } catch (ignLaunch) { launched = false; }
        if (!launched) { clean(dir); throw Error("无法打开文件夹选择窗口。"); }
        var started = new Date().getTime();
        while (!doneFile.exists) {
            if (new Date().getTime() - started > 600000) { clean(dir); throw Error("文件夹选择超时。"); }
            $.sleep(50);
        }
        var chosen = "";
        try { chosen = trim(readOut(resultFile.fsName)); } catch (ignReadRes) { chosen = ""; }
        clean(dir);
        if (!chosen) { return null; }
        return new Folder(chosen);
    }

    // ---------------- UI（非模态，运行后保留并可继续操作） ----------------
    if ($.global.__FRIDGE_OUTLINE_WIN) { try { $.global.__FRIDGE_OUTLINE_WIN.onClose = null; } catch (ignoreOldCb) { } try { $.global.__FRIDGE_OUTLINE_WIN.close(); } catch (ignoreOld) { } $.global.__FRIDGE_OUTLINE_WIN = null; }
    var prefs = loadPrefs();
    var activeDoc = null, activePath = "", activeCount = 0;
    try {
        activeDoc = app.activeDocument;
        activePath = docPath(activeDoc);
        if (activePath) { activeCount = collectProducts(activeDoc).length; }
    } catch (activeErr) { }

    var startAI = activeCount > 0 ? activePath : (prefs.lastAIPath || activePath || "");
    var startOut = prefs.lastOutDir || "";
    if (!startOut && startAI) {
        try { startOut = new File(startAI).parent.fsName + "/轮廓刀版输出"; } catch (e0) { }
    }

    var win = new Window("palette", SCRIPT_TITLE);
    win.orientation = "column"; win.alignChildren = ["fill", "top"]; win.spacing = 8; win.margins = 14;
    win.add("statictext", undefined, "1. 核对修改好的配字 AI（当前已打开的文档会直接读取，未保存的修改也会包含）");
    var rowAI = win.add("group");
    var inpAI = rowAI.add("edittext", undefined, startAI); inpAI.characters = 66;
    var btnUseActive = rowAI.add("button", undefined, "用当前AI");
    var btnChooseAI = rowAI.add("button", undefined, "选择AI");
    var aiInfo = win.add("statictext", undefined, "准备中…");
    aiInfo.preferredSize = [720, 20];

    var rowOut = win.add("group");
    rowOut.add("statictext", undefined, "输出文件夹");
    var inpOut = rowOut.add("edittext", undefined, startOut); inpOut.characters = 52;
    var btnChooseOut = rowOut.add("button", undefined, "选择输出文件夹");

    var panel = win.add("panel", undefined, "刀版参数");
    panel.orientation = "column"; panel.alignChildren = ["fill", "top"]; panel.spacing = 6;
    var r1 = panel.add("group");
    r1.add("statictext", undefined, "成品最长边");
    var ddlLongest = r1.add("dropdownlist", undefined, ["80mm（当前冰箱贴）", "50mm", "50.5mm", "不改尺寸（保持当前图文）", "自定义"]);
    ddlLongest.selection = 0;
    var inpLongest = r1.add("edittext", undefined, "80"); inpLongest.characters = 5;
    r1.add("statictext", undefined, "mm");
    r1.add("statictext", undefined, "   巡边偏移");
    var inpOffset = r1.add("edittext", undefined, "2.5"); inpOffset.characters = 4;
    r1.add("statictext", undefined, "mm");

    var r2 = panel.add("group");
    r2.add("statictext", undefined, "轮廓范围");
    var ddlScope = r2.add("dropdownlist", undefined, ["图片+文字整体（推荐）", "只包图片轮廓"]);
    ddlScope.selection = 0;
    var ckAuto = panel.add("checkbox", undefined, "按刀版外轮廓最长边自动校正（连同图文整体等比缩放；不勾选＝按当前图文大小）");
    ckAuto.value = true;
    panel.add("statictext", undefined, "默认：图片+文字合并成一个外轮廓、巡边 2.5mm、最终刀版最长边 80mm、不开孔；最终路径再做 +3mm → -3mm 圆角偏移并只保留 -3mm 结果；保存前自动把文字全部转曲（创建轮廓），发厂文件不含活字、无需安装字体；只输出一个图文带刀线的 AI，不做最终排版。");

    var status = win.add("statictext", undefined, "请确认 AI 文件与输出文件夹。", { multiline: true });
    status.preferredSize = [720, 28];
    var errorBox = win.add("edittext", undefined, "", { multiline: true, readonly: true, scrolling: true });
    errorBox.preferredSize = [720, 110];
    var btnRow = win.add("group"); btnRow.alignment = "right";
    var btnClose = btnRow.add("button", undefined, "关闭");
    var btnRun = btnRow.add("button", undefined, "开始生成轮廓刀版");

    function refreshAIInfo() {
        var p = trim(inpAI.text);
        if (!p) { aiInfo.text = "请选择配字 AI。"; return; }
        var f = new File(p);
        if (!f.exists) { aiInfo.text = "文件不存在：" + p; return; }
        var ac = "";
        try { if (activeDoc && docPath(activeDoc) && normPath(docPath(activeDoc)) === normPath(f.fsName)) { ac = collectProducts(activeDoc).length; } } catch (e) { }
        if (ac > 0) { aiInfo.text = "当前已打开该 AI：识别到 " + ac + " 个成品组；运行时直接使用当前文档。"; }
        else { aiInfo.text = "已选择 AI 文件；运行时将打开并识别“定制ID_”成品组。"; }
    }
    function selIndex(ddl, fallback) {
        try {
            var s = ddl.selection;
            if (s === null || s === undefined) { return fallback; }
            if (typeof s === "number") { return s; }
            if (s.index !== undefined && s.index !== null) { return s.index; }
        } catch (eSel) { }
        return fallback;
    }
    function prefsFromUI() {
        return {
            lastAIPath: trim(inpAI.text),
            lastOutDir: trim(inpOut.text),
            lastLongest: trim(inpLongest.text),
            lastPreset: selIndex(ddlLongest, 0),
            lastOffset: trim(inpOffset.text),
            lastScope: selIndex(ddlScope, 0) === 1 ? "imageOnly" : "combined",
            lastAutoFit: ckAuto.value ? "1" : "0"
        };
    }
    function savePrefsFromUI() { savePrefs(prefsFromUI()); }

    // 恢复上次参数
    if (prefs.lastPreset !== undefined) {
        var pi = parseInt(prefs.lastPreset, 10);
        if (isFinite(pi) && pi >= 0 && pi < ddlLongest.items.length) { ddlLongest.selection = pi; }
    }
    if (prefs.lastLongest) { inpLongest.text = prefs.lastLongest; }
    if (prefs.lastOffset) { inpOffset.text = prefs.lastOffset; }
    if (prefs.lastScope === "imageOnly") { ddlScope.selection = 1; }
    if (prefs.lastAutoFit === "0") { ckAuto.value = false; }
    if (selIndex(ddlLongest, -1) < 0) { try { ddlLongest.selection = 0; } catch (ignSelInit) { } }

    ddlLongest.onChange = function () {
        var idx = selIndex(ddlLongest, 0), vals = ["80", "50", "50.5", "0"];
        if (idx >= 0 && idx <= 3) { inpLongest.text = vals[idx]; }
        if (idx === 3) { ckAuto.value = false; }
    };
    btnUseActive.onClick = function () {
        var p = "";
        try { p = docPath(app.activeDocument); } catch (e) { }
        if (!p) { errorBox.text = "当前文档尚未保存，请先保存或点「选择AI」。"; return; }
        inpAI.text = p;
        inpOut.text = new File(p).parent.fsName + "/轮廓刀版输出";
        refreshAIInfo(); savePrefsFromUI(); errorBox.text = "";
    };
    btnChooseAI.onClick = function () {
        try {
            var cur = trim(inpAI.text);
            if (cur) {
                var cf = new File(cur), cd = new Folder(cf.parent.fsName);
                if (cd.exists) { Folder.current = cd; }
            }
        } catch (e1) { }
        var f = File.openDialog("选择核对修改好的配字 AI", [["Illustrator 文件 (*.ai)", "*.ai"]], false);
        if (!f) { return; }
        inpAI.text = f.fsName;
        inpOut.text = f.parent.fsName + "/轮廓刀版输出";
        refreshAIInfo(); savePrefsFromUI(); errorBox.text = "";
    };
    btnChooseOut.onClick = function () {
        var cur = trim(inpOut.text), startDir = "";
        try {
            if (cur) {
                var d = new Folder(cur);
                if (d.exists) { startDir = d.fsName; }
                else if (d.parent && d.parent.exists) { startDir = d.parent.fsName; }
            }
            if (!startDir) {
                var ai = trim(inpAI.text);
                if (ai && new File(ai).parent && new File(ai).parent.exists) { startDir = new File(ai).parent.fsName; }
            }
        } catch (e2) { }
        var f = null;
        try { f = pickFolderDialog("选择输出文件夹", startDir); }
        catch (ePick) { try { f = Folder.selectDialog("选择输出文件夹"); } catch (ePick2) { f = null; } }
        if (!f) { return; }
        inpOut.text = f.fsName; savePrefsFromUI(); errorBox.text = "";
    };
    btnClose.onClick = function () {
        try { $.global.__FRIDGE_OUTLINE_CANCEL = true; } catch (ignCloseCancelBtn) { }
        try { $.global.__FRIDGE_OUTLINE_WIN = null; } catch (ignCloseG) { }
        try { win.onClose = null; } catch (ignCloseCb2) { }
        try { win.close(); } catch (ignCloseErr) { }
    };
    win.onClose = function () { try { $.global.__FRIDGE_OUTLINE_CANCEL = true; } catch (ignoreCloseCancel) { } try { if ($.global.__FRIDGE_OUTLINE_WIN === win) { $.global.__FRIDGE_OUTLINE_WIN = null; } } catch (ignoreCloseCb) { } try { win.onClose = null; } catch (ignoreCloseSelf) { } return true; };

    function numField(txt, label, min, max) {
        var v = Number(trim(txt));
        if (!isFinite(v) || v < min || v > max) { throw Error(label + "需为 " + min + "–" + max + " 的数字。"); }
        return v;
    }
    function completeOutlineJob(raw, isErr) {
        var msg = String(raw === undefined || raw === null ? "" : raw).replace(/^\s+|\s+$/g, "");
        try { $.global.__FRIDGE_OUTLINE_JOB_DONE = null; } catch (ignClearDone) { }
        try { $.global.__FRIDGE_OUTLINE_PROGRESS = null; } catch (ignClearProg) { }
        try { $.global.__FRIDGE_OUTLINE_STATE = null; } catch (ignClearState) { }
        if (msg === "CANCELLED") { return; }
        var bad = isErr || msg.indexOf("ERR") === 0 || msg.indexOf("FAILED") === 0;
        try {
            if (bad) {
                msg = msg.replace(/^(ERR|FAILED)\s*/, "");
                status.text = "生成中断";
                errorBox.text = msg;
            } else {
                msg = msg.replace(/^OK\s*/, "");
                status.text = "处理完成。窗口保留，可继续调整或关闭。";
                errorBox.text = msg;
            }
            btnRun.enabled = true; btnClose.enabled = true; btnUseActive.enabled = true; btnChooseAI.enabled = true; btnChooseOut.enabled = true;
            win.update();
        } catch (ignUpdClosed) { }
    }
    btnRun.onClick = function () {
        try {
            var p = trim(inpAI.text), outDir = trim(inpOut.text);
            if (!p && activePath) { p = activePath; inpAI.text = p; }
            if (!p) { throw Error("请先选择核对好的配字 AI。"); }
            if (!(new File(p)).exists) { throw Error("AI 文件不存在：" + p); }
            if (!outDir) { outDir = new File(p).parent.fsName + "/轮廓刀版输出"; inpOut.text = outDir; }
            var offset = numField(inpOffset.text, "巡边偏移", 0.1, 20);
            var target = numField(inpLongest.text, "成品最长边", 0, 600);
            if (target > 0 && target <= 2 * offset) { throw Error("成品最长边必须大于两倍巡边偏移。"); }
            var cfg = {
                aiPath: p,
                outDir: outDir,
                targetMM: target,
                offsetMM: offset,
                scope: selIndex(ddlScope, 0) === 1 ? "imageOnly" : "combined",
                autoFit: ckAuto.value && target > 0
            };
            savePrefsFromUI();
            errorBox.text = "";
            btnRun.enabled = false; btnClose.enabled = true; btnUseActive.enabled = false; btnChooseAI.enabled = false; btnChooseOut.enabled = false;
            status.text = "正在生成轮廓刀版，请稍候…（组数多时请耐心等待）";
            try { win.update(); } catch (u0) { }
            // 关键：palette 按钮回调里不能直接访问 app.activeDocument / 新建文档，会报 “there is no document”。
            // 交给外部 VBS 通过 Illustrator 脚本接口执行，界面保持非模态。
            function qs(v) { return '"' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n") + '"'; }
            var selfPath = "";
            try { selfPath = new File($.fileName).fsName.replace(/\\/g, "/"); } catch (ignSelfPath) { }
            if (!selfPath) { throw Error("无法定位插件文件，请通过 Illustrator「文件 > 脚本」运行本插件。"); }
            var scriptDir = selfPath.replace(/\/[^\/]*$/, "");
            var helper = new File(scriptDir + "/执行轮廓刀版任务.vbs");
            if (!helper.exists) { throw Error("找不到辅助执行器：" + helper.fsName); }
            var cfgStr = "{aiPath:" + qs(cfg.aiPath) +
                ",outDir:" + qs(cfg.outDir) +
                ",targetMM:" + Number(cfg.targetMM) +
                ",offsetMM:" + Number(cfg.offsetMM) +
                ",scope:" + qs(cfg.scope) +
                ",autoFit:" + (cfg.autoFit ? "true" : "false") + "}";
            var jobCode = "try{ $.global.__FRIDGE_OUTLINE_SILENT = true; $.global.__FRIDGE_OUTLINE_SILENT_AT = new Date().getTime(); try{ $.evalFile(new File(" + qs(selfPath) + ")); }catch(eEval){ $.global.__FRIDGE_OUTLINE_SILENT = false; $.global.__FRIDGE_OUTLINE_SILENT_AT = 0; throw eEval; } $.global.__FRIDGE_OUTLINE_SILENT = false; $.global.__FRIDGE_OUTLINE_SILENT_AT = 0; $.global.__FRIDGE_OUTLINE_STATE = null; $.global.__FRIDGE_OUTLINE_CANCEL = false; $.global.__FRIDGE_OUTLINE_JOB_RESULT = ''; var __cfg = " + cfgStr + "; $.global.__FRIDGE_OUTLINE_PREPARE(__cfg); } catch(e) { $.global.__FRIDGE_OUTLINE_SILENT = false; $.global.__FRIDGE_OUTLINE_SILENT_AT = 0; $.global.__FRIDGE_OUTLINE_STATE = null; $.global.__FRIDGE_OUTLINE_JOB_RESULT = 'ERR ' + String(e.message || e) + (e.line ? '（行 ' + e.line + '）' : ''); }";
            var jobFile = new File(Folder.userData.fsName + "/FridgeOutline_job.jsx");
            jobFile.encoding = "UTF-8";
            if (!jobFile.open("w")) { throw Error("无法写入任务文件：" + jobFile.fsName); }
            jobFile.write(jobCode); jobFile.close();
            $.global.__FRIDGE_OUTLINE_JOB_RESULT = "";
            $.global.__FRIDGE_OUTLINE_JOB_DONE = function () { completeOutlineJob($.global.__FRIDGE_OUTLINE_JOB_RESULT, false); };
            $.global.__FRIDGE_OUTLINE_PROGRESS = function (text) { try { if ($.global.__FRIDGE_OUTLINE_WIN === win) { status.text = String(text); } } catch (ignProgText) { } try { if ($.global.__FRIDGE_OUTLINE_WIN === win) { win.update(); } } catch (ignProgUpd) { } };
            var launched = helper.execute();
            if (!launched) { throw Error("启动辅助执行器失败。"); }
        } catch (e) {
            completeOutlineJob("ERR " + fallbackMessage(e), false);
        }
    };

    refreshAIInfo();
    $.global.__FRIDGE_OUTLINE_WIN = win;
    try { win.center(); } catch (ignoreCenter) { }
    win.show();
    $.global.__FRIDGE_OUTLINE_WIN = win;
}());
