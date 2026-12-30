
/*
 * Keychain / sticker cutline workflow for Adobe Illustrator.
 * Persistent panel: process selected objects only, preserve originals, place results on a new layer.
 */
(function () {
    var WORKFLOW_SCRIPT_FILE = File($.fileName);
    var MAX_SELECTION_WITHOUT_CONFIRM = 20;
    var MAX_UNGROUP_DEPTH = 20;
    var FINAL_STROKE_WIDTH_PT = 1;
    var BASE_STAND_TEMPLATE_OPTIONS = [
        { label: "6-8CM", fileName: "6-8CM.ai", overlapMm: 2.5 },
        { label: "10-15CM", fileName: "10-15CM.ai", overlapMm: 2.5 }
    ];
    var DEFAULT_BASE_STAND_TEMPLATE_INDEX = 0;

    function mmToPt(mm) {
        return Number(mm) * 72.0 / 25.4;
    }

    function makeTimestamp() {
        var d = new Date();
        return [
            d.getFullYear(),
            ("0" + (d.getMonth() + 1)).slice(-2),
            ("0" + d.getDate()).slice(-2),
            "_",
            ("0" + d.getHours()).slice(-2),
            ("0" + d.getMinutes()).slice(-2),
            ("0" + d.getSeconds()).slice(-2)
        ].join("");
    }

    function getBounds(item) {
        try {
            return item.visibleBounds;
        } catch (err) {
            return item.geometricBounds;
        }
    }

    function getSizePt(item) {
        var b = getBounds(item);
        return {
            width: Math.abs(b[2] - b[0]),
            height: Math.abs(b[1] - b[3])
        };
    }

    function getCenter(item) {
        var b = getBounds(item);
        return {
            x: (b[0] + b[2]) / 2,
            y: (b[1] + b[3]) / 2
        };
    }

    function boundsArea(item) {
        var b = getBounds(item);
        return Math.abs(b[2] - b[0]) * Math.abs(b[1] - b[3]);
    }

    function resizeItemToMm(item, targetMm, mode) {
        var size = getSizePt(item);
        var basis = Math.max(size.width, size.height);
        if (mode === "width") {
            basis = size.width;
        } else if (mode === "height") {
            basis = size.height;
        }
        if (!basis || basis <= 0) {
            throw new Error("对象尺寸无效，无法缩放。");
        }
        var pct = (mmToPt(targetMm) / basis) * 100.0;
        item.resize(pct, pct, true, true, true, true, pct, Transformation.CENTER);
    }

    function centerItemsOnActiveArtboard(doc, items) {
        var rect = doc.artboards[doc.artboards.getActiveArtboardIndex()].artboardRect;
        var cx = (rect[0] + rect[2]) / 2;
        var cy = (rect[1] + rect[3]) / 2;
        var group = doc.groupItems.add();
        for (var i = 0; i < items.length; i++) {
            items[i].move(group, ElementPlacement.PLACEATEND);
        }
        var b = getBounds(group);
        group.translate(cx - ((b[0] + b[2]) / 2), cy - ((b[1] + b[3]) / 2));
        var moved = [];
        while (group.pageItems.length > 0) {
            var beforeMove = group.pageItems.length;
            var it = group.pageItems[0];
            it.move(doc.activeLayer, ElementPlacement.PLACEATEND);
            moved.push(it);
            if (group.pageItems.length >= beforeMove) { throw Error("移出临时编组未取得进展，已停止以避免循环"); }
        }
        group.remove();
        return moved;
    }

    function distributeHorizontal(items, spacingMm) {
        if (items.length <= 1) {
            return;
        }
        var spacing = mmToPt(spacingMm);
        items.sort(function (a, b) {
            return getBounds(a)[0] - getBounds(b)[0];
        });
        for (var i = 1; i < items.length; i++) {
            var prev = getBounds(items[i - 1]);
            var curr = getBounds(items[i]);
            var targetLeft = prev[2] + spacing;
            items[i].translate(targetLeft - curr[0], 0);
        }
    }

    function distributeByRows(items, spacingMm, itemsPerRow) {
        if (items.length <= 1) {
            return;
        }
        if (!itemsPerRow || itemsPerRow < 1 || itemsPerRow >= items.length) {
            distributeHorizontal(items, spacingMm);
            return;
        }

        var spacing = mmToPt(spacingMm);
        items.sort(function (a, b) {
            return getBounds(a)[0] - getBounds(b)[0];
        });

        var startBounds = getBounds(items[0]);
        var startLeft = startBounds[0];
        var rowTop = startBounds[1];
        var index = 0;

        while (index < items.length) {
            var rowEnd = Math.min(index + itemsPerRow, items.length);
            var rowHeight = 0;
            for (var h = index; h < rowEnd; h++) {
                var hb = getBounds(items[h]);
                rowHeight = Math.max(rowHeight, Math.abs(hb[1] - hb[3]));
            }

            var x = startLeft;
            for (var i = index; i < rowEnd; i++) {
                var b = getBounds(items[i]);
                items[i].translate(x - b[0], rowTop - b[1]);
                b = getBounds(items[i]);
                x = b[2] + spacing;
            }

            rowTop -= rowHeight + spacing;
            index = rowEnd;
        }
    }

    function getUnionBounds(items) {
        var b = getBounds(items[0]);
        var left = b[0];
        var top = b[1];
        var right = b[2];
        var bottom = b[3];
        for (var i = 1; i < items.length; i++) {
            b = getBounds(items[i]);
            left = Math.min(left, b[0]);
            top = Math.max(top, b[1]);
            right = Math.max(right, b[2]);
            bottom = Math.min(bottom, b[3]);
        }
        return [left, top, right, bottom];
    }

    function centerItemsAsRowOnActiveArtboard(doc, items) {
        if (!items || items.length === 0) {
            return;
        }
        var rect = doc.artboards[doc.artboards.getActiveArtboardIndex()].artboardRect;
        var artCx = (rect[0] + rect[2]) / 2;
        var artCy = (rect[1] + rect[3]) / 2;
        var b = getUnionBounds(items);
        var rowCx = (b[0] + b[2]) / 2;
        var rowCy = (b[1] + b[3]) / 2;
        var dx = artCx - rowCx;
        var dy = artCy - rowCy;
        for (var i = 0; i < items.length; i++) {
            items[i].translate(dx, dy);
        }
    }

    function alignItemsToArtboardVerticalCenter(doc, items) {
        var rect = doc.artboards[doc.artboards.getActiveArtboardIndex()].artboardRect;
        var cy = (rect[1] + rect[3]) / 2;
        for (var i = 0; i < items.length; i++) {
            var b = getBounds(items[i]);
            var itemCy = (b[1] + b[3]) / 2;
            items[i].translate(0, cy - itemCy);
        }
    }

    function duplicateSelectionToLayer(doc, sourceItems, layer) {
        var copies = [];
        doc.activeLayer = layer;
        for (var i = 0; i < sourceItems.length; i++) {
            var copy = sourceItems[i].duplicate(layer, ElementPlacement.PLACEATEND);
            copies.push(copy);
        }
        return copies;
    }

    function removeOriginalItems(items) {
        var removed = 0;
        for (var i = 0; i < items.length; i++) {
            try {
                items[i].remove();
                removed++;
            } catch (err) {
            }
        }
        return removed;
    }

    function hasRasterLikeItem(item) {
        if (item.typename === "RasterItem" || item.typename === "PlacedItem") {
            return true;
        }
        if (item.pageItems) {
            for (var i = 0; i < item.pageItems.length; i++) {
                if (hasRasterLikeItem(item.pageItems[i])) {
                    return true;
                }
            }
        }
        return false;
    }

    function makeBlack(c) {
        c.gray = 100;
        return c;
    }

    function setTransparentFillBlackStrokeRecursive(item, strokeWidthPt) {
        var black = new GrayColor();
        var noColor = new NoColor();
        makeBlack(black);
        try {
            if (item.typename === "PathItem") {
                item.filled = false;
                item.fillColor = noColor;
                item.stroked = true;
                item.strokeColor = black;
                item.strokeWidth = strokeWidthPt;
                try {
                    item.strokeJoin = StrokeJoin.ROUNDENDJOIN;
                    item.strokeCap = StrokeCap.ROUNDENDCAP;
                } catch (styleErr) {
                }
            } else if (item.typename === "CompoundPathItem") {
                for (var c = 0; c < item.pathItems.length; c++) {
                    item.pathItems[c].filled = false;
                    item.pathItems[c].fillColor = noColor;
                    item.pathItems[c].stroked = true;
                    item.pathItems[c].strokeColor = black;
                    item.pathItems[c].strokeWidth = strokeWidthPt;
                    try {
                        item.pathItems[c].strokeJoin = StrokeJoin.ROUNDENDJOIN;
                        item.pathItems[c].strokeCap = StrokeCap.ROUNDENDCAP;
                    } catch (compoundStyleErr) {
                    }
                }
            } else if (item.pageItems) {
                for (var i = 0; i < item.pageItems.length; i++) {
                    setTransparentFillBlackStrokeRecursive(item.pageItems[i], strokeWidthPt);
                }
            }
        } catch (err) {
        }
    }

    function setFinalStrokeAndSendBack(item) {
        setTransparentFillBlackStrokeRecursive(item, FINAL_STROKE_WIDTH_PT);
        try {
            item.zOrder(ZOrderMethod.SENDTOBACK);
        } catch (err) {
        }
    }

    function bringLayerToFront(layer) {
        try {
            layer.zOrder(ZOrderMethod.BRINGTOFRONT);
        } catch (err) {
        }
    }

    function hexEncodeAscii(text) {
        var out = "";
        for (var i = 0; i < text.length; i++) {
            var hex = text.charCodeAt(i).toString(16);
            if (hex.length < 2) {
                hex = "0" + hex;
            }
            out += hex;
        }
        return out;
    }

    function writeOffsetPathActionFile(file, setName, actionName, offsetMm) {
        var offsetPt = mmToPt(offsetMm);
        var lines = [
            "/version 3",
            "/name [ " + setName.length,
            hexEncodeAscii(setName),
            "]",
            "/isOpen 0",
            "/actionCount 1",
            "/action-1 {",
            " /name [ " + actionName.length,
            hexEncodeAscii(actionName),
            " ]",
            " /keyIndex 0",
            " /colorIndex 0",
            " /isOpen 0",
            " /eventCount 1",
            " /event-1 {",
            "  /useRulersIn1stQuadrant 0",
            "  /internalName (ai_plugin_offset)",
            "  /localizedName [ 11",
            "  4f66667365742050617468",
            "  ]",
            "  /isOpen 0",
            "  /isOn 1",
            "  /hasDialog 1",
            "  /showDialog 0",
            "  /parameterCount 3",
            "  /parameter-1 {",
            "   /key 1868985204",
            "   /showInPalette -1",
            "   /type (unit real)",
            "   /value " + offsetPt,
            "   /unit 592476268",
            "  }",
            "  /parameter-2 {",
            "   /key 1835627634",
            "   /showInPalette -1",
            "   /type (real)",
            "   /value 4.0",
            "  }",
            "  /parameter-3 {",
            "   /key 1785623664",
            "   /showInPalette -1",
            "   /type (enumerated)",
            "   /name [ 5",
            "   526f756e64",
            "   ]",
            "   /value 0",
            "  }",
            " }",
            "}"
        ];
        file.open("w");
        file.write(lines.join("\n"));
        file.close();
    }

    function loadObjectPathOffsetAction(offsetMm) {
        var setName = "CodexCutline";
        var actionName = "Offset";
        var file = new File(Folder.temp + "/codex_cutline_offset_path.aia");
        writeOffsetPathActionFile(file, setName, actionName, offsetMm);
        try {
            app.unloadAction(setName, "");
        } catch (preUnloadErr) {
        }
        app.loadAction(file);
        return {
            setName: setName,
            actionName: actionName,
            file: file
        };
    }

    function runLoadedObjectPathOffsetAction(actionInfo) {
        app.doScript(actionInfo.actionName, actionInfo.setName, false);
    }

    function unloadObjectPathOffsetAction(actionInfo) {
        if (!actionInfo) {
            return;
        }
        try {
            app.unloadAction(actionInfo.setName, "");
        } catch (unloadErr) {
        }
        try {
            actionInfo.file.remove();
        } catch (removeErr) {
        }
    }

    function runObjectPathOffsetAction(offsetMm) {
        var actionInfo = loadObjectPathOffsetAction(offsetMm);
        try {
            runLoadedObjectPathOffsetAction(actionInfo);
        } finally {
            unloadObjectPathOffsetAction(actionInfo);
        }
    }

    function removeLayerContents(layer) {
        var removed = 0;
        try {
            layer.locked = false;
            layer.visible = true;
        } catch (prepErr) {
        }
        while (layer.pageItems && layer.pageItems.length > 0) {
            try {
                var beforeRemove = layer.pageItems.length;
                layer.pageItems[0].remove();
                removed++;
                if (layer.pageItems.length >= beforeRemove) { throw Error("清理临时图层未取得进展"); }
            } catch (err) {
                break;
            }
        }
        return removed;
    }

    function collectOffsettablePaths(item, out) {
        if (!item) {
            return;
        }
        if (item.typename === "PathItem" || item.typename === "CompoundPathItem") {
            out.push(item);
            return;
        }
        if (item.pageItems) {
            for (var i = 0; i < item.pageItems.length; i++) {
                if (item.pageItems[i].parent === item) { collectOffsettablePaths(item.pageItems[i], out); }
            }
        }
    }

    function isBlackColor(color) {
        if (!color) {
            return false;
        }
        try {
            if (color.typename === "GrayColor") {
                return color.gray >= 95;
            }
            if (color.typename === "RGBColor") {
                return color.red <= 5 && color.green <= 5 && color.blue <= 5;
            }
            if (color.typename === "CMYKColor") {
                return color.black >= 95;
            }
        } catch (err) {
        }
        return false;
    }

    function isBlackFilledPath(item) {
        try {
            if (item.typename === "PathItem") {
                return !item.clipping && item.filled && isBlackColor(item.fillColor);
            }
            if (item.typename === "CompoundPathItem") {
                for (var c = 0; c < item.pathItems.length; c++) {
                    if (item.pathItems[c].filled && isBlackColor(item.pathItems[c].fillColor)) {
                        return true;
                    }
                }
            }
        } catch (err) {
        }
        return false;
    }

    function collectBlackFilledPaths(item, out) {
        if (!item) {
            return;
        }
        if (isBlackFilledPath(item)) {
            out.push(item);
            return;
        }
        if (item.pageItems) {
            for (var i = 0; i < item.pageItems.length; i++) {
                if (item.pageItems[i].parent === item) { collectBlackFilledPaths(item.pageItems[i], out); }
            }
        }
    }

    function collectBlackFilledFromLayer(layer) {
        var out = [];
        for (var i = 0; i < layer.pageItems.length; i++) {
            if (layer.pageItems[i].parent === layer) { collectBlackFilledPaths(layer.pageItems[i], out); }
        }
        return out;
    }

    function removeItems(items) {
        var removed = 0;
        if (!items) {
            return removed;
        }
        for (var i = items.length - 1; i >= 0; i--) {
            try {
                items[i].remove();
                removed++;
            } catch (err) {
            }
        }
        return removed;
    }

    function itemIsInLayer(item, layer) {
        try {
            if (item.layer === layer) {
                return true;
            }
        } catch (layerErr) {
        }
        try {
            var parent = item.parent;
            var hops = 0;
            while (parent && hops++ < 64) {
                if (parent === layer) {
                    return true;
                }
                if (parent.typename === "Document" || parent.typename === "Application") { break; }
                var next = parent.parent;
                if (next === parent) { break; }
                parent = next;
            }
        } catch (parentErr) {
        }
        return false;
    }

    function selectSameFillAndStrokeFromBlackBottom(doc, layer, message) {
        var blackBottoms = collectBlackFilledFromLayer(layer);
        if (blackBottoms.length === 0) {
            throw new Error(message);
        }

        selectItems(doc, [blackBottoms[0]]);
        app.executeMenuCommand("Find Fill & Stroke menu item");

        var menuSelectedItems = collectOffsettableFromSelection(doc);
        var selectedItems = [];
        for (var i = 0; i < menuSelectedItems.length; i++) {
            if (itemIsInLayer(menuSelectedItems[i], layer)) {
                selectedItems.push(menuSelectedItems[i]);
            }
        }
        if (selectedItems.length === 0) {
            throw new Error("选择相同填色和描边后没有可处理对象。");
        }
        selectItems(doc, selectedItems);
        return selectedItems;
    }

    function clearCurrentSelection(doc) {
        var selectedItems = collectOffsettableFromSelection(doc);
        try {
            app.executeMenuCommand("clear");
        } catch (clearErr) {
            removeItems(selectedItems);
        }
    }

    function selectLayerItems(doc, layer) {
        doc.selection = null;
        for (var i = 0; i < layer.pageItems.length; i++) {
            try {
                layer.pageItems[i].selected = true;
            } catch (err) {
            }
        }
    }

    function selectItems(doc, items) {
        if (typeof doc.activate === "function") { doc.activate(); } else { app.activeDocument = doc; }
        doc.selection = null;
        try { doc.selection = items; if (!items.length || (doc.selection && doc.selection.length)) { return; } } catch (assignError) { }
        for (var i = 0; i < items.length; i++) {
            try {
                items[i].selected = true;
            } catch (err) {
            }
        }
    }

    function collectOffsettableFromSelection(doc) {
        var out = [];
        if (!doc.selection) {
            return out;
        }
        for (var i = 0; i < doc.selection.length; i++) {
            collectOffsettablePaths(doc.selection[i], out);
        }
        return out;
    }

    function duplicateItemsToLayer(items, targetLayer) {
        var copies = [];
        for (var i = 0; i < items.length; i++) {
            try {
                copies.push(items[i].duplicate(targetLayer, ElementPlacement.PLACEATEND));
            } catch (err) {
            }
        }
        return copies;
    }

    function largestItemByBounds(items) {
        var largest = null;
        var largestArea = -1;
        for (var i = 0; i < items.length; i++) {
            try {
                var area = boundsArea(items[i]);
                if (area > largestArea) {
                    largest = items[i];
                    largestArea = area;
                }
            } catch (err) {
            }
        }
        return largest;
    }

    function centerDistanceSquared(a, b) {
        var ac = getCenter(a);
        var bc = getCenter(b);
        var dx = ac.x - bc.x;
        var dy = ac.y - bc.y;
        return dx * dx + dy * dy;
    }

    function itemWasUsed(item, usedItems) {
        for (var i = 0; i < usedItems.length; i++) {
            if (usedItems[i] === item) {
                return true;
            }
        }
        return false;
    }

    function bestOffsetForSource(candidates, source, usedItems) {
        var best = null;
        var bestDistance = Number.MAX_VALUE;
        var bestArea = -1;
        var sourceArea = boundsArea(source);

        for (var i = 0; i < candidates.length; i++) {
            if (itemWasUsed(candidates[i], usedItems)) {
                continue;
            }
            try {
                var area = boundsArea(candidates[i]);
                if (area < sourceArea * 1.005) {
                    continue;
                }
                var distance = centerDistanceSquared(candidates[i], source);
                if (distance < bestDistance || (Math.abs(distance - bestDistance) < 0.01 && area > bestArea)) {
                    best = candidates[i];
                    bestDistance = distance;
                    bestArea = area;
                }
            } catch (err) {
            }
        }

        if (best) {
            return best;
        }

        for (i = 0; i < candidates.length; i++) {
            if (itemWasUsed(candidates[i], usedItems)) {
                continue;
            }
            try {
                distance = centerDistanceSquared(candidates[i], source);
                area = boundsArea(candidates[i]);
                if (distance < bestDistance || (Math.abs(distance - bestDistance) < 0.01 && area > bestArea)) {
                    best = candidates[i];
                    bestDistance = distance;
                    bestArea = area;
                }
            } catch (fallbackErr) {
            }
        }
        return best;
    }

    function alignItemCenterToItem(item, target) {
        var itemCenter = getCenter(item);
        var targetCenter = getCenter(target);
        try {
            item.translate(targetCenter.x - itemCenter.x, targetCenter.y - itemCenter.y);
        } catch (err) {
        }
    }

    function ungroupSelectionLimited(doc, maxDepth) {
        for (var depth = 0; depth < maxDepth; depth++) {
            var before = doc.selection.length;
            try {
                app.executeMenuCommand("ungroup");
            } catch (err) {
                break;
            }
            if (!doc.selection || doc.selection.length === before) {
                break;
            }
        }
    }

    function preparedBlackBottoms(doc, layer, opts) {
        try { return selectSameFillAndStrokeFromBlackBottom(doc, layer, "Drop Shadow 扩展后未找到黑色底。"); }
        catch (firstError) {
            if (!opts.batchMode) { throw firstError; }
            if (opts.onStage) { opts.onStage("刷新投影并重新识别主体外轮廓"); }
            app.redraw();
            selectLayerItems(doc, layer);
            app.executeMenuCommand("expandStyle");
            ungroupSelectionLimited(doc, MAX_UNGROUP_DEPTH);
            try { return selectSameFillAndStrokeFromBlackBottom(doc, layer, "Drop Shadow 扩展后未找到黑色底。"); }
            catch (retryError) { throw Error(firstError.message + "；刷新重试后：" + retryError.message); }
        }
    }
    function createDropShadowCutlines(doc, workItems, resultLayer, opts, stamp) {
        var finalPaths = [];
        var prepLayer = doc.layers.add();
        prepLayer.name = "Cutline_Temp_Prepare_" + stamp;
        var batchLayer = doc.layers.add();
        batchLayer.name = "Cutline_Temp_Batch_" + stamp;
        var batchSources = [];
        var batchTargets = [];
        var offsetAction = null;

        try {
            if (opts.onStage) { opts.onStage(opts.vectorOps ? "准备巡边投影" : "加载巡边偏移动作（兼容模式）"); }
            if (!opts.vectorOps) { offsetAction = loadObjectPathOffsetAction(opts.offsetMm); }
            for (var i = 0; i < workItems.length; i++) {
                removeLayerContents(prepLayer);
                var shadow = workItems[i].duplicate(prepLayer, ElementPlacement.PLACEATEND);
                shadow.opacity = opts.opacity;
                var shadowOpacity = opts.opacity / 100.0;
                shadow.applyEffect('<LiveEffect name="Adobe Drop Shadow"><Dict data="R opac ' +
                    shadowOpacity + ' R xoff 0 R yoff 0 R blur 0 B dark 1 I mode 2 "/></LiveEffect>');

                selectItems(doc, [shadow]);
                if (opts.onStage) { opts.onStage("展开巡边投影"); }
                app.executeMenuCommand("expandStyle");
                ungroupSelectionLimited(doc, MAX_UNGROUP_DEPTH);

                if (opts.onStage) { opts.onStage("识别主体外轮廓"); }
                var blackBottoms = preparedBlackBottoms(doc, prepLayer, opts);
                var source = largestItemByBounds(blackBottoms);
                if (!source) {
                    throw new Error("Drop Shadow 扩展后未找到可用黑色底。");
                }
                var prepared = duplicateItemsToLayer([source], batchLayer);
                if (prepared.length === 0) {
                    throw new Error("批量偏移前未能保留黑色底副本。");
                }
                batchSources.push(prepared[0]);
                batchTargets.push(workItems[i]);
            }

            removeLayerContents(prepLayer);
            selectItems(doc, batchSources);
            if (opts.vectorOps) { opts.vectorOps.offset(doc, opts.offsetMm, opts); }
            else {
                if (opts.onStage) { opts.onStage("执行巡边偏移动作（兼容模式）"); }
                runLoadedObjectPathOffsetAction(offsetAction);
            }

            var offsetSelection = collectOffsettableFromSelection(doc);
            if (offsetSelection.length === 0) {
                throw new Error("偏移路径后未找到可设置描边的对象。");
            }

            var usedOutlines = [];
            for (i = 0; i < batchSources.length; i++) {
                var outlineSource = bestOffsetForSource(offsetSelection, batchSources[i], usedOutlines);
                if (!outlineSource) {
                    throw new Error("偏移路径后未找到最终外轮廓。");
                }
                usedOutlines.push(outlineSource);

                var copies = duplicateItemsToLayer([outlineSource], resultLayer);
                if (copies.length === 0) {
                    throw new Error("最终外轮廓未能复制到结果图层。");
                }
                for (var c = 0; c < copies.length; c++) {
                    setFinalStrokeAndSendBack(copies[c]);
                    alignItemCenterToItem(copies[c], batchTargets[i]);
                    if (opts.batchMode) {
                        var outlineCenter = getCenter(copies[c]), imageCenter = getCenter(batchTargets[i]);
                        if (Math.abs(outlineCenter.x - imageCenter.x) > 0.05 || Math.abs(outlineCenter.y - imageCenter.y) > 0.05) { throw Error("巡边主体与图片中心未对齐，未保存此项"); }
                    }
                    finalPaths.push(copies[c]);
                }
            }

            if (!opts.vectorOps) {
                selectLayerItems(doc, batchLayer);
                ungroupSelectionLimited(doc, MAX_UNGROUP_DEPTH);
                selectSameFillAndStrokeFromBlackBottom(doc, batchLayer, "偏移路径后未找到要清除的黑色底。");
                clearCurrentSelection(doc);
            }

            try {
                doc.selection = null;
                removeLayerContents(prepLayer);
                prepLayer.remove();
                removeLayerContents(batchLayer);
                batchLayer.remove();
            } catch (removeErr) {
                try {
                    prepLayer.visible = false;
                } catch (prepHideErr) {
                }
                try {
                    batchLayer.visible = false;
                } catch (batchHideErr) {
                }
            }
            unloadObjectPathOffsetAction(offsetAction);
            return finalPaths;
        } catch (err) {
            unloadObjectPathOffsetAction(offsetAction);
            try {
                prepLayer.visible = false;
            } catch (prepErr) {
            }
            try {
                batchLayer.visible = false;
            } catch (batchErr) {
            }
            throw err;
        }
    }

    function isOuterCutlinePath(path) {
        try {
            if (!path || path.typename !== "PathItem" || path.guides || path.clipping) {
                return false;
            }
            if (!path.stroked || !isBlackColor(path.strokeColor)) {
                return false;
            }
            var b = getBounds(path);
            var minSize = mmToPt(10);
            return Math.abs(b[2] - b[0]) >= minSize || Math.abs(b[1] - b[3]) >= minSize;
        } catch (err) {
            return false;
        }
    }

    function collectCutlinePaths(item, out) {
        if (!item) {
            return;
        }
        if (item.typename === "PathItem") {
            if (isOuterCutlinePath(item)) {
                out.push(item);
            }
            return;
        }
        if (item.typename === "CompoundPathItem") {
            for (var c = 0; c < item.pathItems.length; c++) {
                if (isOuterCutlinePath(item.pathItems[c])) {
                    out.push(item.pathItems[c]);
                }
            }
            return;
        }
        if (item.pageItems) {
            for (var i = 0; i < item.pageItems.length; i++) {
                collectCutlinePaths(item.pageItems[i], out);
            }
        }
    }

    function uniquePaths(paths) {
        var out = [];
        for (var i = 0; i < paths.length; i++) {
            var exists = false;
            for (var j = 0; j < out.length; j++) {
                if (paths[i] === out[j]) {
                    exists = true;
                    break;
                }
            }
            if (!exists) {
                out.push(paths[i]);
            }
        }
        return out;
    }

    function getTopPoint(path) {
        var topY = null;
        var xs = [];
        try {
            var nodes=path.pathPoints, count=nodes.length;
            for (var i = 0; i < count; i++) {
                var anchor = nodes[i].anchor;
                if (topY === null || anchor[1] > topY) {
                    topY = anchor[1];
                    xs = [anchor[0]];
                } else if (Math.abs(anchor[1] - topY) <= 0.5) {
                    xs.push(anchor[0]);
                }
            }
        } catch (err) {
        }

        if (topY === null || xs.length === 0) {
            var b = getBounds(path);
            return {
                x: (b[0] + b[2]) / 2,
                y: b[1]
            };
        }

        var sum = 0;
        for (i = 0; i < xs.length; i++) {
            sum += xs[i];
        }
        return {
            x: sum / xs.length,
            y: topY
        };
    }

    function createHoleCircle(layer, center, diameterMm, filled, stroked) {
        var diameter = mmToPt(diameterMm);
        var radius = diameter / 2;
        var circle = layer.pathItems.ellipse(
            center.y + radius,
            center.x - radius,
            diameter,
            diameter
        );
        circle.filled = filled;
        circle.stroked = stroked;
        if (filled) {
            var fillBlack = new GrayColor();
            makeBlack(fillBlack);
            circle.fillColor = fillBlack;
        } else {
            circle.fillColor = new NoColor();
        }
        if (stroked) {
            var strokeBlack = new GrayColor();
            makeBlack(strokeBlack);
            circle.strokeColor = strokeBlack;
            circle.strokeWidth = FINAL_STROKE_WIDTH_PT;
        }
        return circle;
    }

    function addKeyholeForCutline(doc, path, opts) {
        var layer = path.layer || doc.activeLayer;
        var center = getTopPoint(path);
        var outer = createHoleCircle(layer, center, opts.keyholeOuterMm, false, true);
        var inner = createHoleCircle(layer, center, opts.keyholeInnerMm, true, false);
        try {
            outer.zOrder(ZOrderMethod.BRINGTOFRONT);
            inner.zOrder(ZOrderMethod.BRINGTOFRONT);
        } catch (err) {
        }
        return [outer, inner];
    }

    function runKeyhole(opts, status) {
        var selection = opts && typeof opts.sourceItems !== "undefined" ? opts.sourceItems : getCurrentSelection();
        var doc = opts && opts.document ? opts.document : getCurrentDocument(selection);
        if (!doc) {
            throw new Error("请先打开 Illustrator 文档。");
        }
        if (!selection || selection.length === 0) {
            throw new Error("请先选中需要开钥匙孔的对象。");
        }

        var cutlines = [];
        for (var i = 0; i < selection.length; i++) {
            collectCutlinePaths(selection[i], cutlines);
        }
        cutlines = uniquePaths(cutlines);
        if (cutlines.length === 0) {
            throw new Error("选中对象里未找到黑色外轮廓。");
        }

        var created = [];
        for (i = 0; i < cutlines.length; i++) {
            var pair = addKeyholeForCutline(doc, cutlines[i], opts);
            created.push(pair[0]);
            created.push(pair[1]);
        }
        if (!(opts.batchMode && opts.deferSelection && opts.sourceItems)) doc.selection = created;
        if (!opts.batchMode) { app.redraw(); }
        if (status) {
            status.text = "状态：完成。已开钥匙孔 " + cutlines.length + " 组。";
        }
        return created;
    }

    function getBaseStandTemplateOptionByLabel(label) {
        for (var i = 0; i < BASE_STAND_TEMPLATE_OPTIONS.length; i++) {
            if (BASE_STAND_TEMPLATE_OPTIONS[i].label === label) {
                return BASE_STAND_TEMPLATE_OPTIONS[i];
            }
        }
        return BASE_STAND_TEMPLATE_OPTIONS[DEFAULT_BASE_STAND_TEMPLATE_INDEX];
    }

    function getBaseStandTemplateFile(fileName) {
        var scriptFile = WORKFLOW_SCRIPT_FILE;
        return File(scriptFile.parent.fsName + "/" + fileName);
    }

    function snapshotSelection(doc) {
        var out = [];
        try {
            for (var i = 0; i < doc.selection.length; i++) {
                out.push(doc.selection[i]);
            }
        } catch (err) {
        }
        return out;
    }

    function restoreSelection(doc, items) {
        try {
            doc.selection = null;
            for (var i = 0; i < items.length; i++) {
                try {
                    items[i].selected = true;
                } catch (itemErr) {
                }
            }
        } catch (err) {
        }
    }

    function importBaseStandTemplateAsGroup(targetDoc, targetLayer, file) {
        var originalDoc = app.activeDocument;
        var originalSelection = snapshotSelection(targetDoc);
        var templateDoc = app.open(file);
        app.activeDocument = templateDoc;
        try {
            templateDoc.selection = null;
            app.executeMenuCommand("selectall");
            if (!templateDoc.selection || templateDoc.selection.length === 0) {
                throw new Error("模板文件里没有可复制对象。");
            }
            app.executeMenuCommand("copy");
        } finally {
            templateDoc.close(SaveOptions.DONOTSAVECHANGES);
            app.activeDocument = targetDoc || originalDoc;
        }

        targetDoc.activeLayer = targetLayer;
        targetDoc.selection = null;
        app.executeMenuCommand("paste");
        var pasted = snapshotSelection(targetDoc);
        if (pasted.length === 0) {
            restoreSelection(targetDoc, originalSelection);
            throw new Error("模板粘贴失败，未得到底座对象。");
        }

        var group = targetLayer.groupItems.add();
        for (var i = 0; i < pasted.length; i++) {
            try {
                pasted[i].move(group, ElementPlacement.PLACEATEND);
            } catch (moveErr) {
            }
        }
        if (group.pageItems.length === 0) {
            try {
                group.remove();
            } catch (removeErr) {
            }
            restoreSelection(targetDoc, originalSelection);
            throw new Error("模板对象无法组合。");
        }
        restoreSelection(targetDoc, originalSelection);
        return group;
    }

    function collectLargestCutlinePerSelectedObject(selection) {
        var cutlines = [];
        for (var i = 0; i < selection.length; i++) {
            var candidates = [];
            collectCutlinePaths(selection[i], candidates);
            candidates = uniquePaths(candidates);
            if (candidates.length === 0) {
                continue;
            }
            var best = candidates[0];
            var bestArea = boundsArea(best);
            for (var c = 1; c < candidates.length; c++) {
                var area = boundsArea(candidates[c]);
                if (area > bestArea) {
                    best = candidates[c];
                    bestArea = area;
                }
            }
            cutlines.push(best);
        }
        return uniquePaths(cutlines);
    }

    function alignBaseStandToCutline(stand, cutline, overlapMm) {
        var sb = getBounds(stand);
        var cb = getBounds(cutline);
        var standCx = (sb[0] + sb[2]) / 2;
        var cutlineCx = (cb[0] + cb[2]) / 2;
        var targetTop = cb[3] + mmToPt(overlapMm);
        stand.translate(cutlineCx - standCx, targetTop - sb[1]);
    }

    function runBaseStand(opts, status) {
        opts = opts || {};
        var templateName = opts.templateName || BASE_STAND_TEMPLATE_OPTIONS[DEFAULT_BASE_STAND_TEMPLATE_INDEX].fileName;
        var overlapMm = isNaN(Number(opts.overlapMm)) ? BASE_STAND_TEMPLATE_OPTIONS[DEFAULT_BASE_STAND_TEMPLATE_INDEX].overlapMm : Number(opts.overlapMm);
        var selection = typeof opts.sourceItems !== "undefined" ? opts.sourceItems : getCurrentSelection();
        var doc = opts.document || getCurrentDocument(selection);
        if (!doc) {
            throw new Error("请先打开 Illustrator 文档。");
        }
        if (!selection || selection.length === 0) {
            throw new Error("请先选中需要添加底座的对象。");
        }

        var file = getBaseStandTemplateFile(templateName);
        if (!file.exists) {
            throw new Error("没有找到模板文件：" + file.fsName);
        }

        var cutlines = collectLargestCutlinePerSelectedObject(selection);
        if (cutlines.length === 0) {
            throw new Error("选中对象里没有找到可用外轮廓线。");
        }

        var layer = doc.activeLayer;
        var prototype = importBaseStandTemplateAsGroup(doc, layer, file);
        prototype.hidden = true;

        var created = [];
        for (var i = 0; i < cutlines.length; i++) {
            var stand = prototype.duplicate(layer, ElementPlacement.PLACEATEND);
            stand.hidden = false;
            alignBaseStandToCutline(stand, cutlines[i], overlapMm);
            try {
                stand.zOrder(ZOrderMethod.BRINGTOFRONT);
            } catch (zErr) {
            }
            created.push(stand);
        }

        prototype.remove();
        doc.selection = created;
        app.redraw();
        if (status) {
            status.text = "状态：完成。已添加底座 " + created.length + " 个，模板 " + templateName + "，上移 " + overlapMm + " mm。";
        }
        return created;
    }

    function createPanel() {
        var w = new Window("palette", "亚克力辅助插件");
        w.orientation = "column";
        w.alignChildren = "fill";
        w.spacing = 8;
        w.margins = [14, 12, 14, 12];
        w.preferredSize.width = 390;

        function numberCell(parent, label, value, unit, labelChars) {
            var cell = parent.add("group");
            cell.orientation = "row";
            cell.alignChildren = ["left", "center"];
            cell.spacing = 4;
            var labelText = cell.add("statictext", undefined, label);
            labelText.characters = labelChars || 7;
            var input = cell.add("edittext", undefined, String(value));
            input.characters = 5;
            cell.add("statictext", undefined, unit);
            return input;
        }

        function compactRow(parent, spacingValue) {
            var row = parent.add("group");
            row.orientation = "row";
            row.alignChildren = ["left", "center"];
            row.spacing = spacingValue || 8;
            return row;
        }

        function setupPanel(panel) {
            panel.orientation = "column";
            panel.alignChildren = "left";
            panel.margins = [10, 16, 10, 8];
            panel.spacing = 6;
        }

        function setupButton(button, width) {
            button.preferredSize.width = width || 96;
            button.preferredSize.height = 28;
        }

        var viewRow = w.add("group");
        viewRow.orientation = "row";
        viewRow.alignChildren = ["left", "center"];
        var expandedRadio = viewRow.add("radiobutton", undefined, "展开");
        var collapsedRadio = viewRow.add("radiobutton", undefined, "收缩");
        expandedRadio.value = true;

        var contentGroup = w.add("group");
        contentGroup.orientation = "column";
        contentGroup.alignChildren = "fill";

        var tabs = contentGroup.add("tabbedpanel");
        tabs.alignChildren = "fill";
        tabs.preferredSize.width = 370;
        var mainTab = tabs.add("tab", undefined, "面板A");
        mainTab.orientation = "column";
        mainTab.alignChildren = "fill";
        mainTab.margins = [8, 10, 8, 8];
        mainTab.spacing = 8;
        var mergeTab = tabs.add("tab", undefined, "面板B");
        mergeTab.orientation = "column";
        mergeTab.alignChildren = "fill";
        mergeTab.margins = [8, 10, 8, 8];
        mergeTab.spacing = 8;
        tabs.selection = mainTab;

        var batchTab = tabs.add("tab", undefined, "批量套版");
        batchTab.orientation = "column";
        batchTab.alignChildren = "fill";
        batchTab.add("statictext", undefined, "扫描素材名称，套用模板，执行生产工序并保存 AI。");
        var batchLaunch = batchTab.add("button", undefined, "打开批量自动化");
        batchLaunch.onClick = function () {
            var batchFile = File(WORKFLOW_SCRIPT_FILE.parent.fsName + "/批量套版.jsx");
            if (!batchFile.exists) { alert("未找到批量套版.jsx，请完整解压脚本包。"); return; }
            setAllButtonsEnabled(false);
            if (typeof BridgeTalk === "undefined") {
                try { $.evalFile(batchFile); }
                finally { setAllButtonsEnabled(true); updateMergeModeUi(); }
                return;
            }
            var task = new BridgeTalk();
            task.target = BridgeTalk.appSpecifier;
            task.body = "$.evalFile(File(" + quoteForScript(batchFile.fsName) + "));";
            task.onResult = task.onError = function () { setAllButtonsEnabled(true); updateMergeModeUi(); };
            if (!task.send()) { setAllButtonsEnabled(true); updateMergeModeUi(); alert("未能启动批量自动化。"); }
        };

        var batchResizePanel = mainTab.add("panel", undefined, "批量修改尺寸");
        setupPanel(batchResizePanel);
        var batchResizeRow = compactRow(batchResizePanel);
        var batchResizeSize = numberCell(batchResizeRow, "目标尺寸:", 45, "mm", 7);
        var batchResizeModeRow = compactRow(batchResizePanel);
        batchResizeModeRow.add("statictext", undefined, "缩放方式:");
        var batchResizeLongest = batchResizeModeRow.add("radiobutton", undefined, "最长边");
        var batchResizeByWidth = batchResizeModeRow.add("radiobutton", undefined, "宽度");
        var batchResizeByHeight = batchResizeModeRow.add("radiobutton", undefined, "高度");
        batchResizeLongest.value = true;
        var batchResizeNote = batchResizePanel.add("statictext", undefined, "只处理当前选中对象，保持比例缩放，不删除原图。");
        batchResizeNote.characters = 32;
        var batchResizeButtons = batchResizePanel.add("group");
        batchResizeButtons.alignment = "right";
        var batchResizeButton = batchResizeButtons.add("button", undefined, "批量改尺寸");
        setupButton(batchResizeButton);

        var tracePanel = mainTab.add("panel", undefined, "自动巡边");
        setupPanel(tracePanel);

        var resizeEnabled = tracePanel.add("checkbox", undefined, "修改图案尺寸");
        resizeEnabled.value = false;

        var traceSizeRow = compactRow(tracePanel);
        var targetSize = numberCell(traceSizeRow, "目标尺寸:", 45, "mm", 7);
        var offset = numberCell(traceSizeRow, "偏移路径:", 2.5, "mm", 7);

        var traceLayoutRow = compactRow(tracePanel);
        var spacing = numberCell(traceLayoutRow, "分布间距:", 50, "mm", 7);
        var itemsPerRow = numberCell(traceLayoutRow, "每行数量:", 50, "个", 7);

        var modeRow = compactRow(tracePanel);
        modeRow.add("statictext", undefined, "缩放方式:");
        var longest = modeRow.add("radiobutton", undefined, "最长边");
        var byWidth = modeRow.add("radiobutton", undefined, "宽度");
        var byHeight = modeRow.add("radiobutton", undefined, "高度");
        longest.value = true;

        var traceButtons = tracePanel.add("group");
        traceButtons.alignment = "right";
        var runButton = traceButtons.add("button", undefined, "自动巡边");
        setupButton(runButton);

        var keyholePanel = mainTab.add("panel", undefined, "钥匙孔设置");
        setupPanel(keyholePanel);
        var keyholeSizeRow = compactRow(keyholePanel);
        var keyholeOuter = numberCell(keyholeSizeRow, "外圆直径:", 8, "mm", 7);
        var keyholeInner = numberCell(keyholeSizeRow, "内圆直径:", 2.5, "mm", 7);
        var keyholeButtons = keyholePanel.add("group");
        keyholeButtons.alignment = "right";
        var keyholeButton = keyholeButtons.add("button", undefined, "开钥匙孔");
        setupButton(keyholeButton);

        var baseStandPanel = mergeTab.add("panel", undefined, "底座设置");
        setupPanel(baseStandPanel);
        var baseTemplateRow = compactRow(baseStandPanel, 6);
        baseTemplateRow.add("statictext", undefined, "底座规格:");
        var baseTemplateChoice = baseTemplateRow.add("dropdownlist", undefined, []);
        baseTemplateChoice.preferredSize.width = 132;
        for (var btIndex = 0; btIndex < BASE_STAND_TEMPLATE_OPTIONS.length; btIndex++) {
            baseTemplateChoice.add("item", BASE_STAND_TEMPLATE_OPTIONS[btIndex].label);
        }
        baseTemplateChoice.selection = DEFAULT_BASE_STAND_TEMPLATE_INDEX;
        var baseOverlap = numberCell(baseTemplateRow, "上移:", BASE_STAND_TEMPLATE_OPTIONS[DEFAULT_BASE_STAND_TEMPLATE_INDEX].overlapMm, "mm", 4);
        baseTemplateChoice.onChange = function () {
            var opt = getBaseStandTemplateOptionByLabel(baseTemplateChoice.selection.text);
            baseOverlap.text = String(opt.overlapMm);
        };
        var baseStandButtons = baseStandPanel.add("group");
        baseStandButtons.alignment = "right";
        var baseStandButton = baseStandButtons.add("button", undefined, "添加底座");
        setupButton(baseStandButton);

        var mergePanel = mergeTab.add("panel", undefined, "合并操作");
        setupPanel(mergePanel);

        var mergeTypeRow = compactRow(mergePanel, 6);
        mergeTypeRow.add("statictext", undefined, "合并类型:");
        var mergeTypeChoice = mergeTypeRow.add("dropdownlist", undefined, ["合并钥匙孔", "合并底座"]);
        mergeTypeChoice.preferredSize.width = 108;
        mergeTypeChoice.selection = 0;
        var mergeOffset = numberCell(mergeTypeRow, "偏移:", 2.5, "mm", 4);

        var mergeScopeText = mergePanel.add("statictext", undefined, "操作范围: 当前选中同样黑色线");
        mergeScopeText.characters = 28;

        var mergeButtons = mergePanel.add("group");
        mergeButtons.alignment = "right";
        var mergeSelectSeedButton = mergeButtons.add("button", undefined, "选择边框线");
        var mergeRunButton = mergeButtons.add("button", undefined, "执行合并");
        setupButton(mergeSelectSeedButton);
        setupButton(mergeRunButton);

        function num(input, name) {
            var v = parseFloat(input.text);
            if (isNaN(v)) {
                throw new Error(name + " 不是有效数字。");
            }
            return v;
        }

        function intNum(input, name) {
            var v = parseInt(input.text, 10);
            if (isNaN(v) || v < 1) {
                throw new Error(name + " 不是有效整数。");
            }
            return v;
        }

        function updateResizeUi() {
            targetSize.enabled = resizeEnabled.value;
            longest.enabled = resizeEnabled.value;
            byWidth.enabled = resizeEnabled.value;
            byHeight.enabled = resizeEnabled.value;
        }

        function readOptions() {
            var doResize = resizeEnabled.value;
            return {
                resizeEnabled: doResize,
                targetMm: doResize ? num(targetSize, "图案目标尺寸") : 0,
                mode: byWidth.value ? "width" : (byHeight.value ? "height" : "longest"),
                spacingMm: num(spacing, "水平分布间距"),
                itemsPerRow: intNum(itemsPerRow, "每行数量"),
                offsetMm: num(offset, "偏移路径"),
                opacity: 100,
                xShiftMm: 0,
                yShiftMm: 0
            };
        }

        function readBatchResizeOptions() {
            return {
                targetMm: num(batchResizeSize, "批量改尺寸目标尺寸"),
                mode: batchResizeByWidth.value ? "width" : (batchResizeByHeight.value ? "height" : "longest")
            };
        }

        function readKeyholeOptions() {
            return {
                keyholeOuterMm: num(keyholeOuter, "外圆直径"),
                keyholeInnerMm: num(keyholeInner, "内圆直径")
            };
        }

        function readBaseStandOptions() {
            var opt = getBaseStandTemplateOptionByLabel(baseTemplateChoice.selection.text);
            return {
                templateName: opt.fileName,
                overlapMm: num(baseOverlap, "上移压入")
            };
        }

        function readMergeOptions() {
            var isBase = mergeTypeChoice.selection && mergeTypeChoice.selection.text === "合并底座";
            var offsetMm = parseFloat(mergeOffset.text);
            if (!isBase && isNaN(offsetMm)) {
                throw new Error("偏移路径不是有效数字。");
            }
            return {
                offsetMm: isNaN(offsetMm) ? 2.5 : offsetMm,
                mode: isBase ? "mergeBaseStand" : "merge"
            };
        }

        function quoteForScript(value) {
            return '"' + String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
        }

        function optionsToSource(opts) {
            return "({" +
                "resizeEnabled:" + (opts.resizeEnabled ? "true" : "false") + "," +
                "targetMm:" + Number(opts.targetMm) + "," +
                "mode:" + quoteForScript(opts.mode) + "," +
                "spacingMm:" + Number(opts.spacingMm) + "," +
                "itemsPerRow:" + Number(opts.itemsPerRow) + "," +
                "offsetMm:" + Number(opts.offsetMm) + "," +
                "opacity:100," +
                "xShiftMm:0," +
                "yShiftMm:0" +
                "})";
        }

        function batchResizeOptionsToSource(opts) {
            return "({" +
                "targetMm:" + Number(opts.targetMm) + "," +
                "mode:" + quoteForScript(opts.mode) +
                "})";
        }

        function keyholeOptionsToSource(opts) {
            return "({" +
                "keyholeOuterMm:" + Number(opts.keyholeOuterMm) + "," +
                "keyholeInnerMm:" + Number(opts.keyholeInnerMm) +
                "})";
        }

        function baseStandOptionsToSource(opts) {
            return "({" +
                "templateName:" + quoteForScript(opts.templateName) + "," +
                "overlapMm:" + Number(opts.overlapMm) +
                "})";
        }

        function mergeOptionsToSource(opts) {
            return "({" +
                "offsetMm:" + Number(opts.offsetMm) + "," +
                "mode:" + quoteForScript(opts.mode || "merge") +
                "})";
        }

        function mergeScriptPathSource(scriptFile) {
            var mergeImpl = File(scriptFile.parent.fsName + "/ai_keychain_merge_keyhole_impl.jsx");
            var mergeMain = File(scriptFile.parent.fsName + "/ai_keychain_merge_keyhole.jsx");
            if (mergeImpl.exists) {
                return quoteForScript(mergeImpl.fsName);
            }
            return quoteForScript(mergeMain.fsName);
        }

        function setAllButtonsEnabled(enabled) {
            runButton.enabled = enabled;
            keyholeButton.enabled = enabled;
            baseStandButton.enabled = enabled;
            mergeSelectSeedButton.enabled = enabled && !(mergeTypeChoice.selection && mergeTypeChoice.selection.text === "合并底座");
            mergeRunButton.enabled = enabled;
            batchResizeButton.enabled = enabled;
            batchLaunch.enabled = enabled;
            closeButton.enabled = enabled;
        }

        function updateMergeModeUi() {
            var isBase = mergeTypeChoice.selection && mergeTypeChoice.selection.text === "合并底座";
            mergeOffset.enabled = !isBase;
            mergeSelectSeedButton.enabled = !isBase;
            mergeScopeText.text = isBase ?
                "操作范围: 当前选中底座线所在范围，可批量。" :
                "操作范围: 当前选中同样黑色线";
        }

        function runWorkflowInIllustrator(opts) {
            var scriptFile = WORKFLOW_SCRIPT_FILE;
            if (typeof BridgeTalk === "undefined") {
                runWorkflow(opts, status);
                return;
            }

            runButton.enabled = false;
            keyholeButton.enabled = false;
            baseStandButton.enabled = false;
            closeButton.enabled = false;
            var bt = new BridgeTalk();
            bt.target = "illustrator";
            bt.body = [
                "$.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__ = true;",
                "$.global.__AI_KEYCHAIN_WORKFLOW_RUN_OPTIONS__ = " + optionsToSource(opts) + ";",
                "$.global.__AI_KEYCHAIN_WORKFLOW_RUN_RESULT__ = '';",
                "$.evalFile(File(" + quoteForScript(scriptFile.fsName) + "));",
                "$.global.__AI_KEYCHAIN_WORKFLOW_RUN_RESULT__;"
            ].join("\n");
            bt.onResult = function (result) {
                status.text = result && result.body ? result.body : "状态：完成。";
                runButton.enabled = true;
                keyholeButton.enabled = true;
                baseStandButton.enabled = true;
                closeButton.enabled = true;
            };
            bt.onError = function (err) {
                status.text = "状态：失败 - " + (err && err.body ? err.body : "BridgeTalk 执行失败");
                runButton.enabled = true;
                keyholeButton.enabled = true;
                baseStandButton.enabled = true;
                closeButton.enabled = true;
            };
            bt.send();
        }

        function runBatchResizeInIllustrator(opts) {
            var scriptFile = WORKFLOW_SCRIPT_FILE;
            if (typeof BridgeTalk === "undefined") {
                runBatchResize(opts, status);
                return;
            }

            setAllButtonsEnabled(false);
            var bt = new BridgeTalk();
            bt.target = "illustrator";
            bt.body = [
                "$.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__ = true;",
                "$.global.__AI_KEYCHAIN_BATCH_RESIZE_RUN_OPTIONS__ = " + batchResizeOptionsToSource(opts) + ";",
                "$.global.__AI_KEYCHAIN_BATCH_RESIZE_RUN_RESULT__ = '';",
                "$.evalFile(File(" + quoteForScript(scriptFile.fsName) + "));",
                "$.global.__AI_KEYCHAIN_BATCH_RESIZE_RUN_RESULT__;"
            ].join("\n");
            bt.onResult = function (result) {
                status.text = result && result.body ? result.body : "状态：完成。";
                setAllButtonsEnabled(true);
            };
            bt.onError = function (err) {
                status.text = "状态：失败 - " + (err && err.body ? err.body : "BridgeTalk 执行失败");
                setAllButtonsEnabled(true);
            };
            bt.send();
        }

        function runKeyholeInIllustrator(opts) {
            var scriptFile = WORKFLOW_SCRIPT_FILE;
            if (typeof BridgeTalk === "undefined") {
                runKeyhole(opts, status);
                return;
            }

            runButton.enabled = false;
            keyholeButton.enabled = false;
            baseStandButton.enabled = false;
            closeButton.enabled = false;
            var bt = new BridgeTalk();
            bt.target = "illustrator";
            bt.body = [
                "$.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__ = true;",
                "$.global.__AI_KEYCHAIN_KEYHOLE_RUN_OPTIONS__ = " + keyholeOptionsToSource(opts) + ";",
                "$.global.__AI_KEYCHAIN_KEYHOLE_RUN_RESULT__ = '';",
                "$.evalFile(File(" + quoteForScript(scriptFile.fsName) + "));",
                "$.global.__AI_KEYCHAIN_KEYHOLE_RUN_RESULT__;"
            ].join("\n");
            bt.onResult = function (result) {
                status.text = result && result.body ? result.body : "状态：完成。";
                runButton.enabled = true;
                keyholeButton.enabled = true;
                baseStandButton.enabled = true;
                closeButton.enabled = true;
            };
            bt.onError = function (err) {
                status.text = "状态：失败 - " + (err && err.body ? err.body : "BridgeTalk 执行失败");
                runButton.enabled = true;
                keyholeButton.enabled = true;
                baseStandButton.enabled = true;
                closeButton.enabled = true;
            };
            bt.send();
        }

        function runBaseStandInIllustrator(opts) {
            var scriptFile = WORKFLOW_SCRIPT_FILE;
            if (typeof BridgeTalk === "undefined") {
                runBaseStand(opts, status);
                return;
            }

            runButton.enabled = false;
            keyholeButton.enabled = false;
            baseStandButton.enabled = false;
            closeButton.enabled = false;
            var bt = new BridgeTalk();
            bt.target = "illustrator";
            bt.body = [
                "$.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__ = true;",
                "$.global.__AI_KEYCHAIN_BASE_STAND_RUN_OPTIONS__ = " + baseStandOptionsToSource(opts) + ";",
                "$.global.__AI_KEYCHAIN_BASE_STAND_RUN_RESULT__ = '';",
                "$.evalFile(File(" + quoteForScript(scriptFile.fsName) + "));",
                "$.global.__AI_KEYCHAIN_BASE_STAND_RUN_RESULT__;"
            ].join("\n");
            bt.onResult = function (result) {
                status.text = result && result.body ? result.body : "状态：完成。";
                runButton.enabled = true;
                keyholeButton.enabled = true;
                baseStandButton.enabled = true;
                closeButton.enabled = true;
            };
            bt.onError = function (err) {
                status.text = "状态：失败 - " + (err && err.body ? err.body : "BridgeTalk 执行失败");
                runButton.enabled = true;
                keyholeButton.enabled = true;
                baseStandButton.enabled = true;
                closeButton.enabled = true;
            };
            bt.send();
        }

        function runMergeOperationInIllustrator(opts) {
            var scriptFile = WORKFLOW_SCRIPT_FILE;
            if (typeof BridgeTalk === "undefined") {
                throw new Error("合并操作需要通过 Illustrator 执行。");
            }

            setAllButtonsEnabled(false);
            var bt = new BridgeTalk();
            bt.target = "illustrator";
            bt.body = [
                "var __mergeFile = File(" + mergeScriptPathSource(scriptFile) + ");",
                "if (!__mergeFile.exists) { throw new Error('没有找到合并操作脚本：' + __mergeFile.fsName); }",
                "$.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_OPTIONS__ = " + mergeOptionsToSource(opts) + ";",
                "$.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_RESULT__ = '';",
                "$.evalFile(__mergeFile);",
                "$.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_RESULT__;"
            ].join("\n");
            bt.onResult = function (result) {
                status.text = result && result.body ? result.body : "状态：完成。";
                setAllButtonsEnabled(true);
            };
            bt.onError = function (err) {
                status.text = "状态：失败 - " + (err && err.body ? err.body : "合并操作执行失败");
                setAllButtonsEnabled(true);
            };
            bt.send();
        }

        var buttons = w.add("group");
        buttons.alignment = "right";
        var helpButton = buttons.add("button", undefined, "说明");
        var closeButton = buttons.add("button", undefined, "关闭面板");
        setupButton(helpButton, 82);
        setupButton(closeButton, 96);

        var status = w.add("statictext", undefined, "状态：面板已就绪。选中图案后点击自动巡边。");
        status.characters = 36;

        function setExpanded(expanded) {
            contentGroup.visible = expanded;
            expandedRadio.value = expanded;
            collapsedRadio.value = !expanded;
            try {
                w.layout.layout(true);
            } catch (layoutErr) {
            }
        }

        expandedRadio.onClick = function () {
            setExpanded(true);
        };
        collapsedRadio.onClick = function () {
            setExpanded(false);
        };

        runButton.onClick = function () {
            try {
                status.text = "状态：执行中，请等待 Illustrator 完成当前操作。";
                runWorkflowInIllustrator(readOptions());
            } catch (err) {
                status.text = "状态：失败 - " + err.message;
                runButton.enabled = true;
                keyholeButton.enabled = true;
                baseStandButton.enabled = true;
                closeButton.enabled = true;
            }
        };

        mergeTypeChoice.onChange = function () {
            updateMergeModeUi();
        };

        mergeSelectSeedButton.onClick = function () {
            try {
                status.text = "状态：正在选择合并钥匙孔边框线。";
                var opts = readMergeOptions();
                opts.mode = "selectSeed";
                runMergeOperationInIllustrator(opts);
            } catch (err) {
                status.text = "状态：失败 - " + err.message;
                setAllButtonsEnabled(true);
            }
        };

        mergeRunButton.onClick = function () {
            try {
                var opts = readMergeOptions();
                status.text = opts.mode === "mergeBaseStand" ? "状态：正在合并底座。" : "状态：正在合并钥匙孔。";
                runMergeOperationInIllustrator(opts);
            } catch (err) {
                status.text = "状态：失败 - " + err.message;
                setAllButtonsEnabled(true);
            }
        };

        batchResizeButton.onClick = function () {
            try {
                status.text = "状态：正在批量改尺寸。";
                runBatchResizeInIllustrator(readBatchResizeOptions());
            } catch (err) {
                status.text = "状态：失败 - " + err.message;
                setAllButtonsEnabled(true);
            }
        };

        keyholeButton.onClick = function () {
            try {
                status.text = "状态：正在给选中对象开钥匙孔。";
                runKeyholeInIllustrator(readKeyholeOptions());
            } catch (err) {
                status.text = "状态：失败 - " + err.message;
                runButton.enabled = true;
                keyholeButton.enabled = true;
                baseStandButton.enabled = true;
                closeButton.enabled = true;
            }
        };

        baseStandButton.onClick = function () {
            try {
                status.text = "状态：正在给选中对象添加底座。";
                runBaseStandInIllustrator(readBaseStandOptions());
            } catch (err) {
                status.text = "状态：失败 - " + err.message;
                runButton.enabled = true;
                keyholeButton.enabled = true;
                baseStandButton.enabled = true;
                closeButton.enabled = true;
            }
        };

        helpButton.onClick = function () {
            alert("自动巡边说明：\n\n" +
                "1. 选中需要处理的图案后点击“自动巡边”。\n" +
                "2. 当前流程按手工步骤执行：投影、扩展外观、取消编组、选相同填色描边、偏移路径、清除黑底。\n" +
                "3. 偏移路径位移使用面板数值，连接为圆角。\n" +
                "4. 最终描边固定为 1 pt 黑色细线。\n\n" +
                "开钥匙孔说明：\n\n" +
                "1. 只处理当前选中的对象。\n" +
                "2. 外圆和内圆尺寸使用面板里的钥匙孔设置。\n" +
                "3. 不会自动处理全页面。\n\n" +
                "添加底座说明：\n\n" +
                "1. 只处理当前选中的对象。\n" +
                "2. 底座规格会调用同目录下对应 AI 模板。\n" +
                "3. 上移压入数值越大，底座越往上压进外轮廓。\n\n" +
                "批量改尺寸说明：\n\n" +
                "1. 在面板A使用，只处理当前选中对象。\n" +
                "2. 保持比例缩放，不删除原图。");
        };

        closeButton.onClick = function () {
            w.close();
            $.global.__AI_KEYCHAIN_CUTLINE_PANEL__ = null;
        };

        w.onClose = function () {
            $.global.__AI_KEYCHAIN_CUTLINE_PANEL__ = null;
        };

        updateMergeModeUi();
        resizeEnabled.onClick = updateResizeUi;
        updateResizeUi();
        return w;
    }

    function getCurrentSelection() {
        try {
            if (app.selection && app.selection.length > 0) {
                return app.selection;
            }
        } catch (selectionErr) {
        }
        try {
            if (app.activeDocument && app.activeDocument.selection && app.activeDocument.selection.length > 0) {
                return app.activeDocument.selection;
            }
        } catch (docSelectionErr) {
        }
        return null;
    }

    function getCurrentDocument(selection) {
        if (selection && selection.length > 0) {
            try {
                if (selection[0].layer && selection[0].layer.parent) {
                    return selection[0].layer.parent;
                }
            } catch (selectionDocErr) {
            }
        }
        try {
            return app.activeDocument;
        } catch (activeDocErr) {
        }
        return null;
    }

    function runBatchResize(opts, status) {
        var selection = getCurrentSelection();
        if (!selection || selection.length === 0) {
            throw new Error("请先选中要改尺寸的图片或对象。");
        }

        var items = [];
        for (var i = 0; i < selection.length; i++) {
            items.push(selection[i]);
        }

        var resized = 0;
        var failed = 0;
        for (i = 0; i < items.length; i++) {
            try {
                resizeItemToMm(items[i], opts.targetMm, opts.mode);
                resized++;
            } catch (err) {
                failed++;
            }
        }

        app.redraw();
        if (status) {
            status.text = "状态：完成。已改尺寸 " + resized + " 个" + (failed > 0 ? "，失败 " + failed + " 个。" : "。");
        }
    }

    function runWorkflow(opts, status) {
        var selection = opts && typeof opts.sourceItems !== "undefined" ? opts.sourceItems : getCurrentSelection();
        var doc = opts && opts.document ? opts.document : getCurrentDocument(selection);
        if (!doc) {
            throw new Error("请先打开 Illustrator 文档。");
        }
        if (!selection || selection.length === 0) {
            throw new Error("请先选中要处理的图案。脚本不会自动 Ctrl+A。");
        }

        var originalSelection = [];
        for (var s = 0; s < selection.length; s++) {
            originalSelection.push(selection[s]);
        }
        if (originalSelection.length > MAX_SELECTION_WITHOUT_CONFIRM) {
            if (!confirm("当前选中 " + originalSelection.length + " 个对象，可能导致 Illustrator 卡顿。是否继续？")) {
                if (status) {
                    status.text = "状态：已取消。";
                }
                return;
            }
        }

        var stamp = makeTimestamp();
        var layer = doc.layers.add();
        layer.name = "Cutline_Result_" + stamp;
        bringLayerToFront(layer);
        doc.activeLayer = layer;

        var workItems = duplicateSelectionToLayer(doc, originalSelection, layer);
        if (!opts.preserveLayout) { workItems = centerItemsOnActiveArtboard(doc, workItems); }

        var doResize = opts.resizeEnabled !== false;
        if (doResize) {
            for (var i = 0; i < workItems.length; i++) {
                resizeItemToMm(workItems[i], opts.targetMm, opts.mode);
            }
        }
        if (!opts.preserveLayout) {
            alignItemsToArtboardVerticalCenter(doc, workItems);
            distributeByRows(workItems, opts.spacingMm, opts.itemsPerRow);
            centerItemsAsRowOnActiveArtboard(doc, workItems);
        }

        var finalPaths = createDropShadowCutlines(doc, workItems, layer, opts, stamp);
        var processed = finalPaths.length;
        if (processed === 0) {
            throw new Error("未生成可用偏移路径。");
        }
        doc.selection = null;
        if (!opts.batchMode) { app.redraw(); }
        var removedOriginals = removeOriginalItems(originalSelection);
        if (status) {
            status.text = "状态：完成。处理 " + processed + " 个，" + (doResize ? "已修改尺寸，" : "保留原尺寸，") + "删除原稿 " + removedOriginals + " 个。结果图层：" + layer.name;
        }
        return { layer: layer, artwork: workItems, cutlines: finalPaths };
    }

    if ($.global.__ACRYLIC_LOAD_WORKFLOW_API__) {
        $.global.__ACRYLIC_LOAD_WORKFLOW_API__ = null;
        $.global.__ACRYLIC_WORKFLOW_API__ = {
            trace: function (opts) {
                return runWorkflow(opts, { text: "" });
            },
            keyhole: runKeyhole,
            stand: runBaseStand
        };
        return;
    }

    var isBridgeTalkRun = !!$.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__;

    if (isBridgeTalkRun && $.global.__AI_KEYCHAIN_WORKFLOW_RUN_OPTIONS__) {
        $.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__ = null;
        var runOptions = $.global.__AI_KEYCHAIN_WORKFLOW_RUN_OPTIONS__;
        $.global.__AI_KEYCHAIN_WORKFLOW_RUN_OPTIONS__ = null;
        try {
            var runStatus = { text: "" };
            runWorkflow(runOptions, runStatus);
            $.global.__AI_KEYCHAIN_WORKFLOW_RUN_RESULT__ = runStatus.text || "状态：完成。";
        } catch (runErr) {
            $.global.__AI_KEYCHAIN_WORKFLOW_RUN_RESULT__ = "状态：失败 - " + runErr.message;
        }
        return;
    }

    if (isBridgeTalkRun && $.global.__AI_KEYCHAIN_KEYHOLE_RUN_OPTIONS__) {
        $.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__ = null;
        var keyholeRunOptions = $.global.__AI_KEYCHAIN_KEYHOLE_RUN_OPTIONS__;
        $.global.__AI_KEYCHAIN_KEYHOLE_RUN_OPTIONS__ = null;
        try {
            var keyholeRunStatus = { text: "" };
            runKeyhole(keyholeRunOptions, keyholeRunStatus);
            $.global.__AI_KEYCHAIN_KEYHOLE_RUN_RESULT__ = keyholeRunStatus.text || "状态：完成。";
        } catch (keyholeRunErr) {
            $.global.__AI_KEYCHAIN_KEYHOLE_RUN_RESULT__ = "状态：失败 - " + keyholeRunErr.message;
        }
        return;
    }

    if (isBridgeTalkRun && $.global.__AI_KEYCHAIN_BASE_STAND_RUN_OPTIONS__) {
        $.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__ = null;
        var baseStandRunOptions = $.global.__AI_KEYCHAIN_BASE_STAND_RUN_OPTIONS__;
        $.global.__AI_KEYCHAIN_BASE_STAND_RUN_OPTIONS__ = null;
        try {
            var baseStandRunStatus = { text: "" };
            runBaseStand(baseStandRunOptions, baseStandRunStatus);
            $.global.__AI_KEYCHAIN_BASE_STAND_RUN_RESULT__ = baseStandRunStatus.text || "状态：完成。";
        } catch (baseStandRunErr) {
            $.global.__AI_KEYCHAIN_BASE_STAND_RUN_RESULT__ = "状态：失败 - " + baseStandRunErr.message;
        }
        return;
    }

    if (isBridgeTalkRun && $.global.__AI_KEYCHAIN_BATCH_RESIZE_RUN_OPTIONS__) {
        $.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__ = null;
        var batchResizeRunOptions = $.global.__AI_KEYCHAIN_BATCH_RESIZE_RUN_OPTIONS__;
        $.global.__AI_KEYCHAIN_BATCH_RESIZE_RUN_OPTIONS__ = null;
        try {
            var batchResizeRunStatus = { text: "" };
            runBatchResize(batchResizeRunOptions, batchResizeRunStatus);
            $.global.__AI_KEYCHAIN_BATCH_RESIZE_RUN_RESULT__ = batchResizeRunStatus.text || "状态：完成。";
        } catch (batchResizeRunErr) {
            $.global.__AI_KEYCHAIN_BATCH_RESIZE_RUN_RESULT__ = "状态：失败 - " + batchResizeRunErr.message;
        }
        return;
    }

    $.global.__AI_KEYCHAIN_RUN_FROM_BRIDGETALK__ = null;
    $.global.__AI_KEYCHAIN_WORKFLOW_RUN_OPTIONS__ = null;
    $.global.__AI_KEYCHAIN_KEYHOLE_RUN_OPTIONS__ = null;
    $.global.__AI_KEYCHAIN_BASE_STAND_RUN_OPTIONS__ = null;
    $.global.__AI_KEYCHAIN_BATCH_RESIZE_RUN_OPTIONS__ = null;

    if (!ensureAuthorizedForPanel()) {
        return;
    }

    if ($.global.__AI_KEYCHAIN_CUTLINE_PANEL__) {
        try {
            $.global.__AI_KEYCHAIN_CUTLINE_PANEL__.close();
        } catch (oldPanelErr) {
        }
        $.global.__AI_KEYCHAIN_CUTLINE_PANEL__ = null;
    }

    try {
        $.global.__AI_KEYCHAIN_CUTLINE_PANEL__ = createPanel();
        $.global.__AI_KEYCHAIN_CUTLINE_PANEL__.center();
        $.global.__AI_KEYCHAIN_CUTLINE_PANEL__.show();
    } catch (panelErr) {
        $.global.__AI_KEYCHAIN_CUTLINE_PANEL__ = null;
        alert("亚克力辅助插件面板打开失败：\n" + panelErr.message);
    }
})();
