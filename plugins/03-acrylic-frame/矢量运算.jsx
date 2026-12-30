/* 批处理用：直接展开偏移效果和路径查找器，免加载/播放临时动作。 */
(function () {
    var offsetSequence = 0;
    function items(doc) {
        var source = doc.selection || [], out = [], i;
        for (i = 0; i < source.length; i++) { out.push(source[i]); }
        if (!out.length) { throw Error("矢量运算没有选中对象"); }
        return out;
    }
    function select(doc, values) {
        doc.selection = null;
        try { doc.selection = values; if (!values.length || (doc.selection && doc.selection.length)) { return; } } catch (e) { }
        for (var i = 0; i < values.length; i++) { values[i].selected = true; }
    }
    function activate(doc) { if (typeof doc.activate === "function") { doc.activate(); } else { app.activeDocument = doc; } }
    function stage(opts, text) { if (opts && typeof opts.onStage === "function") { opts.onStage(text); } }
    function bounds(values) {
        var out = null, b, i;
        for (i = 0; i < values.length; i++) {
            b = values[i].geometricBounds;
            if (!out) { out = [b[0], b[1], b[2], b[3]]; }
            else { out[0] = Math.min(out[0], b[0]); out[1] = Math.max(out[1], b[1]); out[2] = Math.max(out[2], b[2]); out[3] = Math.min(out[3], b[3]); }
        }
        return out;
    }
    function identities(doc) {
        var source = doc.pageItems || [], value = { complete: source.length > 0, ids: {} };
        for (var i = 0; i < source.length; i++) {
            try {
                var id = source[i].uuid;
                if (typeof id !== "string" || !id) { value.complete = false; }
                else { value.ids["$" + id] = true; }
            } catch (e) { value.complete = false; }
        }
        return value;
    }
    function expandedItems(doc, tags, prior, opts) {
        if (doc.selection && doc.selection.length) { return items(doc); }
        stage(opts, "刷新并恢复偏移结果选区");
        app.redraw();
        var all = doc.pageItems || [], found = [], i, parent, nested, depth;
        function owned(item) {
            try {
                if (tags["$" + item.name]) { return true; }
                if (!prior.complete) { return false; }
                return typeof item.uuid === "string" && !!item.uuid && !prior.ids["$" + item.uuid];
            } catch (e) { return false; }
        }
        for (i = 0; i < all.length; i++) {
            if (!owned(all[i])) { continue; }
            parent = all[i].parent; nested = false;
            for (depth = 0; parent && depth < 64 && parent.typename !== "Layer" && parent.typename !== "Document"; depth++) {
                if (owned(parent)) { nested = true; break; }
                parent = parent.parent;
            }
            if (!nested) { found.push(all[i]); }
        }
        if (!found.length) { throw Error("偏移展开后选区丢失，且未找到本次标记的有效路径"); }
        select(doc, found); return items(doc);
    }
    function offset(doc, amountMm, opts) {
        activate(doc);
        var originals = items(doc), before = bounds(originals), prior = identities(doc), copies = [], tags = {}, i;
        stage(opts, "偏移路径 " + (amountMm > 0 ? "+" : "") + amountMm + "mm（直接矢量运算）");
        var pt = Number(amountMm) * 72 / 25.4;
        if (!isFinite(pt) || !pt) { throw Error("偏移量必须是非零有效数值"); }
        // 与“对象 > 路径 > 偏移路径”一样保留输入路径，供旧流程后续筛选和清理。
        for (i = 0; i < originals.length; i++) {
            var copy = originals[i].duplicate(originals[i], ElementPlacement.PLACEAFTER);
            copy.name = "__ACRYLIC_OFFSET_" + (++offsetSequence);
            tags["$" + copy.name] = true;
            copies.push(copy);
            copy.applyEffect('<LiveEffect name="Adobe Offset Path"><Dict data="R mlim 4 R ofst ' + pt + ' I jntp 0 "/></LiveEffect>');
        }
        select(doc, copies);
        app.executeMenuCommand("expandStyle");
        var result = expandedItems(doc, tags, prior, opts), after = bounds(result);
        if (!isFinite(after[2] - after[0]) || !isFinite(after[1] - after[3]) || after[2] - after[0] <= 0.001 || after[1] - after[3] <= 0.001) { throw Error("偏移结果没有有效轮廓"); }
        var beforeSize = Math.max(before[2] - before[0], before[1] - before[3]);
        var afterSize = Math.max(after[2] - after[0], after[1] - after[3]);
        if ((amountMm > 0 && afterSize <= beforeSize + 0.001) || (amountMm < 0 && afterSize >= beforeSize - 0.001)) {
            throw Error("偏移效果没有按预期改变路径尺寸，已停止此项；可切换兼容模式检查");
        }
        return result;
    }
    function unite(doc, opts) {
        activate(doc); items(doc);
        stage(opts, "合并轮廓（直接路径查找器）");
        app.executeMenuCommand("group");
        app.executeMenuCommand("Live Pathfinder Add");
        app.executeMenuCommand("expandStyle");
        // 只解开刚创建的一层，不反复对整个文档解组。
        try { app.executeMenuCommand("ungroup"); } catch (e) { }
        return items(doc);
    }
    $.global.__ACRYLIC_VECTOR_OPS__ = { offset: offset, unite: unite };
}());
