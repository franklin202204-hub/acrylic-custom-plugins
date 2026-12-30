#target illustrator

/*
 * Merge keyhole outlines after auto cutline and keyhole placement.
 * Manual workflow equivalent:
 * Select Same Fill & Stroke -> Pathfinder Unite -> Offset +N -> Offset -N
 * -> red stroke -> ungroup -> select same black stroke -> clear.
 */
(function () {
    $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_IMPL_PATH__ = $.fileName;

    var MAX_UNGROUP_DEPTH = 12;
    var DEFAULT_OFFSET_MM = 2.5;
    var ENTRY_ALERT_TEXT = "合并操作脚本入口正常：已执行到正式 JSX。\n接下来会打开合并操作面板。";
    var LAST_SCOPE_BOUNDS_KEY = "__AI_KEYCHAIN_MERGE_KEYHOLE_LAST_SCOPE_BOUNDS__";
    var BATCH_VECTOR_OPS = null, BATCH_PROGRESS_OPTIONS = null;

    function mmToPt(mm) {
        return Number(mm) * 72.0 / 25.4;
    }

    function getBounds(item) {
        try {
            return item.visibleBounds;
        } catch (err) {
            return item.geometricBounds;
        }
    }

    function boundsArea(item) {
        var b = getBounds(item);
        return Math.abs(b[2] - b[0]) * Math.abs(b[1] - b[3]);
    }

    function expandBounds(bounds, padPt) {
        return [
            bounds[0] - padPt,
            bounds[1] + padPt,
            bounds[2] + padPt,
            bounds[3] - padPt
        ];
    }

    function cloneBounds(bounds) {
        return bounds ? [bounds[0], bounds[1], bounds[2], bounds[3]] : null;
    }

    function unionBoundsFromItems(items) {
        if (!items || items.length === 0) {
            return null;
        }
        var out = null;
        for (var i = 0; i < items.length; i++) {
            try {
                var b = getBounds(items[i]);
                if (!out) {
                    out = [b[0], b[1], b[2], b[3]];
                } else {
                    out[0] = Math.min(out[0], b[0]);
                    out[1] = Math.max(out[1], b[1]);
                    out[2] = Math.max(out[2], b[2]);
                    out[3] = Math.min(out[3], b[3]);
                }
            } catch (err) {
            }
        }
        return out;
    }

    function boundsCenterInside(bounds, outerBounds) {
        var cx = (bounds[0] + bounds[2]) / 2;
        var cy = (bounds[1] + bounds[3]) / 2;
        return cx >= outerBounds[0] && cx <= outerBounds[2] &&
            cy <= outerBounds[1] && cy >= outerBounds[3];
    }

    function boundsIntersect(bounds, outerBounds) {
        if (!bounds || !outerBounds) {
            return false;
        }
        return bounds[2] >= outerBounds[0] &&
            bounds[0] <= outerBounds[2] &&
            bounds[1] >= outerBounds[3] &&
            bounds[3] <= outerBounds[1];
    }

    function boundsDeltaScore(bounds, targetBounds) {
        if (!bounds || !targetBounds) {
            return 999999999;
        }
        return Math.abs(bounds[0] - targetBounds[0]) +
            Math.abs(bounds[1] - targetBounds[1]) +
            Math.abs(bounds[2] - targetBounds[2]) +
            Math.abs(bounds[3] - targetBounds[3]);
    }

    function boundsCenterDistanceScore(bounds, targetBounds) {
        if (!bounds || !targetBounds) {
            return 999999999;
        }
        var cx = (bounds[0] + bounds[2]) / 2;
        var cy = (bounds[1] + bounds[3]) / 2;
        var tx = (targetBounds[0] + targetBounds[2]) / 2;
        var ty = (targetBounds[1] + targetBounds[3]) / 2;
        return Math.abs(cx - tx) + Math.abs(cy - ty);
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

    function loadOffsetAction(offsetMm) {
        var setName = "CodexMergeKeyhole";
        var actionName = offsetMm >= 0 ? "OffsetPlus" : "OffsetMinus";
        var file = new File(Folder.temp + "/codex_merge_keyhole_offset_" + actionName + ".aia");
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

    function runOffsetAction(offsetMm) {
        if (BATCH_VECTOR_OPS) { BATCH_VECTOR_OPS.offset(app.activeDocument, offsetMm, BATCH_PROGRESS_OPTIONS); return; }
        var actionInfo = loadOffsetAction(offsetMm);
        try {
            app.doScript(actionInfo.actionName, actionInfo.setName, false);
        } finally {
            try {
                app.unloadAction(actionInfo.setName, "");
            } catch (unloadErr) {
            }
            try {
                actionInfo.file.remove();
            } catch (removeErr) {
            }
        }
    }

    function runActionFromString(setName, actionName, actionSource) {
        var file = new File(Folder.temp + "/" + setName + "_" + actionName + ".aia");
        file.open("w");
        file.write(actionSource);
        file.close();
        try {
            app.unloadAction(setName, "");
        } catch (preUnloadErr) {
        }
        app.loadAction(file);
        try {
            app.doScript(actionName, setName, false);
        } finally {
            try {
                app.unloadAction(setName, "");
            } catch (unloadErr) {
            }
            try {
                file.remove();
            } catch (removeErr) {
            }
        }
    }

    function runPathfinderUniteAction() {
        if (BATCH_VECTOR_OPS) { BATCH_VECTOR_OPS.unite(app.activeDocument, BATCH_PROGRESS_OPTIONS); return; }
        var setName = "CodexPathfinderUnite";
        var actionName = "Unite";
        var actionSource = [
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
            "  /internalName (ai_plugin_pathfinder)",
            "  /localizedName [ 10",
            "   5061746866696e646572",
            "  ]",
            "  /isOpen 0",
            "  /isOn 1",
            "  /hasDialog 0",
            "  /parameterCount 1",
            "  /parameter-1 {",
            "   /key 1851878757",
            "   /showInPalette -1",
            "   /type (enumerated)",
            "   /name [ 3",
            "    416464",
            "   ]",
            "   /value 0",
            "  }",
            " }",
            "}"
        ].join("\n");
        runActionFromString(setName, actionName, actionSource);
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

    function isBlackColor(color) {
        if (!color) {
            return false;
        }
        try {
            if (color.typename === "GrayColor") {
                return color.gray >= 95;
            }
            if (color.typename === "RGBColor") {
                return color.red <= 8 && color.green <= 8 && color.blue <= 8;
            }
            if (color.typename === "CMYKColor") {
                return color.black >= 90 && color.cyan <= 10 && color.magenta <= 10 && color.yellow <= 10;
            }
            if (color.typename === "SpotColor") {
                return isBlackColor(color.spot.color);
            }
        } catch (err) {
        }
        return false;
    }

    function isNearBlackStroke(path) {
        try {
            return path.stroked && isBlackColor(path.strokeColor);
        } catch (err) {
            return false;
        }
    }

    function isRedColor(color) {
        if (!color) {
            return false;
        }
        try {
            if (color.typename === "RGBColor") {
                return color.red >= 220 && color.green <= 60 && color.blue <= 60;
            }
            if (color.typename === "CMYKColor") {
                return color.cyan <= 15 && color.magenta >= 75 && color.yellow >= 70 && color.black <= 15;
            }
            if (color.typename === "SpotColor") {
                return isRedColor(color.spot.color);
            }
        } catch (err) {
        }
        return false;
    }

    function isRedStroke(path) {
        try {
            return path.stroked && isRedColor(path.strokeColor);
        } catch (err) {
            return false;
        }
    }

    function colorSummary(color) {
        if (!color) {
            return "none";
        }
        try {
            if (color.typename === "GrayColor") {
                return "Gray:" + color.gray;
            }
            if (color.typename === "RGBColor") {
                return "RGB:" + color.red + "," + color.green + "," + color.blue;
            }
            if (color.typename === "CMYKColor") {
                return "CMYK:" + color.cyan + "," + color.magenta + "," + color.yellow + "," + color.black;
            }
            if (color.typename === "SpotColor") {
                return "Spot:" + color.spot.name + "/" + colorSummary(color.spot.color);
            }
            return color.typename;
        } catch (err) {
            return "unknown";
        }
    }

    function makeRedStrokeColor() {
        var red = new RGBColor();
        red.red = 255;
        red.green = 0;
        red.blue = 0;
        return red;
    }

    function makeBlackStrokeColor() {
        var black = new RGBColor();
        black.red = 0;
        black.green = 0;
        black.blue = 0;
        return black;
    }

    function isNoFill(path) {
        try {
            return !path.filled || path.fillColor.typename === "NoColor";
        } catch (err) {
            return !path.filled;
        }
    }

    function isClosedPath(path) {
        try {
            return !!path.closed;
        } catch (err) {
            return false;
        }
    }

    function collectPaths(item, out) {
        if (!item) {
            return;
        }
        if (item.typename === "PathItem") {
            if (!item.guides && !item.clipping) {
                out.push(item);
            }
            return;
        }
        if (item.typename === "CompoundPathItem") {
            for (var c = 0; c < item.pathItems.length; c++) {
                if (!item.pathItems[c].guides && !item.pathItems[c].clipping) {
                    out.push(item.pathItems[c]);
                }
            }
            return;
        }
        if (item.pageItems) {
            for (var i = 0; i < item.pageItems.length; i++) {
                if (item.pageItems[i].parent === item) { collectPaths(item.pageItems[i], out); }
            }
        }
    }

    function collectPathsFromSelection(doc) {
        var out = [];
        if (!doc.selection) {
            return out;
        }
        for (var i = 0; i < doc.selection.length; i++) {
            collectPaths(doc.selection[i], out);
        }
        return out;
    }

    function isDocumentRoot(item) {
        try { return item.parent.typename === "Layer" || item.parent.typename === "Document"; }
        catch (e) { return false; }
    }

    function collectPathsFromDocument(doc) {
        var out = [];
        for (var i = 0; i < doc.pageItems.length; i++) {
            if (isDocumentRoot(doc.pageItems[i])) { collectPaths(doc.pageItems[i], out); }
        }
        return out;
    }

    function keepLikelyFinalSelection(doc) {
        var paths = collectPathsFromSelection(doc);
        if (paths.length <= 1) {
            return paths;
        }

        var largest = null;
        var largestArea = -1;
        for (var i = 0; i < paths.length; i++) {
            try {
                var area = boundsArea(paths[i]);
                if (area > largestArea) {
                    largest = paths[i];
                    largestArea = area;
                }
            } catch (err) {
            }
        }
        if (!largest || largestArea <= 0) {
            return paths;
        }

        var keep = [largest];
        for (i = 0; i < paths.length; i++) {
            if (paths[i] === largest) {
                continue;
            }
            try {
                var smallArea = boundsArea(paths[i]);
                if (smallArea > 0 && smallArea <= largestArea * 0.12) {
                    keep.push(paths[i]);
                }
            } catch (smallErr) {
            }
        }
        selectItems(doc, keep);
        return keep;
    }

    function keepLikelyBatchFinalSelection(doc) {
        var paths = collectPathsFromSelection(doc);
        if (paths.length <= 1) {
            return paths;
        }
        var keep = filterLikelyBorderSeeds(paths);
        selectItems(doc, keep);
        return keep;
    }

    function keepLikelyInsetSelection(doc) {
        var paths = collectPathsFromSelection(doc);
        if (paths.length <= 1) {
            return paths;
        }

        var largestArea = -1;
        for (var i = 0; i < paths.length; i++) {
            try {
                largestArea = Math.max(largestArea, boundsArea(paths[i]));
            } catch (areaErr) {
            }
        }
        if (largestArea <= 0) {
            return paths;
        }

        var inset = null;
        var insetArea = -1;
        for (i = 0; i < paths.length; i++) {
            try {
                var area = boundsArea(paths[i]);
                if (area >= largestArea * 0.25 && (inset === null || area < insetArea)) {
                    inset = paths[i];
                    insetArea = area;
                }
            } catch (insetErr) {
            }
        }
        if (!inset) {
            return keepLikelyFinalSelection(doc);
        }

        selectItems(doc, [inset]);
        return [inset];
    }

    function keepInsetRelativeToExpandedSelection(doc, expandedPaths) {
        var paths = collectPathsFromSelection(doc);
        if (paths.length <= 1) {
            return paths;
        }

        var expandedArea = -1;
        if (expandedPaths && expandedPaths.length > 0) {
            for (var e = 0; e < expandedPaths.length; e++) {
                try {
                    expandedArea = Math.max(expandedArea, boundsArea(expandedPaths[e]));
                } catch (expandedErr) {
                }
            }
        }
        if (expandedArea <= 0) {
            return keepLikelyInsetSelection(doc);
        }

        var inset = null;
        var insetArea = -1;
        for (var i = 0; i < paths.length; i++) {
            try {
                var area = boundsArea(paths[i]);
                if (area < expandedArea * 0.98 && area >= expandedArea * 0.25 && area > insetArea) {
                    inset = paths[i];
                    insetArea = area;
                }
            } catch (err) {
            }
        }
        if (!inset) {
            return keepLikelyInsetSelection(doc);
        }

        selectItems(doc, [inset]);
        return [inset];
    }

    function keepBatchInsetRelativeToExpandedSelection(doc, expandedPaths) {
        var paths = collectPathsFromSelection(doc);
        if (paths.length <= 1) {
            return paths;
        }

        var keep = filterLikelyBorderSeeds(paths);
        selectItems(doc, keep);
        return keep;
    }

    function containsItem(items, item) {
        if (!items) {
            return false;
        }
        for (var i = 0; i < items.length; i++) {
            if (items[i] === item) {
                return true;
            }
        }
        return false;
    }

    function keepNewOffsetSelection(doc, previousPaths) {
        var paths = collectPathsFromSelection(doc);
        var created = [];
        for (var i = 0; i < paths.length; i++) {
            if (!containsItem(previousPaths, paths[i])) {
                created.push(paths[i]);
            }
        }
        if (created.length === 0) {
            return keepLikelyInsetSelection(doc);
        }
        selectItems(doc, created);
        return created;
    }

    function keepNewBatchOffsetSelection(doc, previousDocumentPaths, expandedPaths) {
        var paths = collectPathsFromSelection(doc);
        var created = [];
        for (var i = 0; i < paths.length; i++) {
            if (!containsItem(previousDocumentPaths, paths[i])) {
                created.push(paths[i]);
            }
        }
        if (created.length > 0) {
            var keep = filterLikelyBorderSeeds(created);
            selectItems(doc, keep);
            return keep;
        }
        return keepBatchInsetRelativeToExpandedSelection(doc, expandedPaths);
    }

    function keepNewBatchOffsetSelectionClosestToSeeds(doc, previousDocumentPaths, seedPaths, expandedPaths) {
        var paths = collectPathsFromSelection(doc);
        var created = [];
        for (var i = 0; i < paths.length; i++) {
            if (!containsItem(previousDocumentPaths, paths[i])) {
                created.push(paths[i]);
            }
        }
        if (created.length === 0) {
            return keepNewBatchOffsetSelection(doc, previousDocumentPaths, expandedPaths);
        }

        var keep = [];
        for (var s = 0; s < seedPaths.length; s++) {
            var seedBounds = null;
            try {
                seedBounds = getBounds(seedPaths[s]);
            } catch (seedErr) {
                continue;
            }
            var seedArea = boundsArea(seedPaths[s]);
            var best = chooseBestCreatedOffsetForSeed(created, keep, seedBounds, seedArea, true);
            if (!best) {
                best = chooseBestCreatedOffsetForSeed(created, keep, seedBounds, seedArea, false);
            }
            if (best) {
                keep.push(best);
            }
        }
        if (keep.length === 0) {
            return keepNewBatchOffsetSelection(doc, previousDocumentPaths, expandedPaths);
        }
        selectItems(doc, keep);
        return keep;
    }

    function chooseBestCreatedOffsetForSeed(created, keep, seedBounds, seedArea, closedOnly) {
        var best = null;
        var bestScore = 999999999;
        var minArea = seedArea > 0 ? seedArea * 0.35 : 0;
        for (var c = 0; c < created.length; c++) {
            if (containsItem(keep, created[c])) {
                continue;
            }
            if (closedOnly && !isClosedPath(created[c])) {
                continue;
            }
            try {
                var area = boundsArea(created[c]);
                if (area < minArea) {
                    continue;
                }
                var createdBounds = getBounds(created[c]);
                var score = boundsCenterDistanceScore(createdBounds, seedBounds) * 20 +
                    boundsDeltaScore(createdBounds, seedBounds);
                if (seedArea > 0) {
                    score += Math.abs(area - seedArea) / seedArea;
                }
                if (score < bestScore) {
                    best = created[c];
                    bestScore = score;
                }
            } catch (createdErr) {
            }
        }
        return best;
    }

    function keepSelectionClosestToBounds(doc, targetBounds) {
        var paths = collectPathsFromSelection(doc);
        if (paths.length <= 1) {
            return paths;
        }

        var best = null;
        var bestScore = 999999999;
        for (var i = 0; i < paths.length; i++) {
            try {
                var score = boundsDeltaScore(getBounds(paths[i]), targetBounds);
                if (score < bestScore) {
                    best = paths[i];
                    bestScore = score;
                }
            } catch (err) {
            }
        }
        if (!best) {
            return keepLikelyInsetSelection(doc);
        }
        selectItems(doc, [best]);
        return [best];
    }

    function collectBlackStrokePaths(item, out) {
        var paths = [];
        collectPaths(item, paths);
        for (var i = 0; i < paths.length; i++) {
            try {
                if (isNearBlackStroke(paths[i])) {
                    out.push(paths[i]);
                }
            } catch (err) {
            }
        }
    }

    function noBlackStrokeMessage(items) {
        var paths = [];
        if (items) {
            for (var i = 0; i < items.length; i++) {
                collectPaths(items[i], paths);
            }
        }
        var stroked = 0;
        var colors = [];
        for (var p = 0; p < paths.length; p++) {
            try {
                if (paths[p].stroked) {
                    stroked++;
                    if (colors.length < 3) {
                        colors.push(colorSummary(paths[p].strokeColor));
                    }
                }
            } catch (err) {
            }
        }
        if (stroked > 0) {
            return "当前选中对象里没有黑色描边路径；检测到 " + stroked + " 条描边，但颜色不是黑色：" + colors.join(" / ") + "。请选中未处理过的原始黑色结果组。";
        }
        if (paths.length > 0) {
            return "当前选中对象里有 " + paths.length + " 条路径，但没有描边路径。请选中自动巡边和钥匙孔生成的原始黑色结果组。";
        }
        return "当前选中对象里没有可识别路径。请选中自动巡边和钥匙孔生成的原始黑色结果组。";
    }

    function collectBlackStrokePathsFromItems(items) {
        var out = [];
        if (!items) {
            return out;
        }
        for (var i = 0; i < items.length; i++) {
            collectBlackStrokePaths(items[i], out);
        }
        return out;
    }

    function collectRedStrokePathsFromItems(items) {
        var out = [];
        if (!items) {
            return out;
        }
        for (var i = 0; i < items.length; i++) {
            var paths = [];
            collectPaths(items[i], paths);
            for (var p = 0; p < paths.length; p++) {
                try {
                    if (isRedStroke(paths[p])) {
                        out.push(paths[p]);
                    }
                } catch (err) {
                }
            }
        }
        return out;
    }

    function collectRedStrokePathsFromDocumentInBounds(doc, bounds) {
        var out = [];
        for (var i = 0; i < doc.pageItems.length; i++) {
            if (!isDocumentRoot(doc.pageItems[i])) { continue; }
            var paths = [];
            collectPaths(doc.pageItems[i], paths);
            for (var p = 0; p < paths.length; p++) {
                try {
                    if (isRedStroke(paths[p]) && boundsIntersect(getBounds(paths[p]), bounds)) {
                        out.push(paths[p]);
                    }
                } catch (err) {
                }
            }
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

    function clearDuplicateRedStrokesForSeeds(doc, seedPaths, offsetMm) {
        var keep = [];
        var remove = [];
        var pad = Math.abs(mmToPt(offsetMm)) * 2 + 10;
        var allBounds = unionBoundsFromItems(seedPaths);
        if (!allBounds) {
            return 0;
        }

        var seedInfos = [];
        for (var s = 0; s < seedPaths.length; s++) {
            try {
                seedInfos.push({
                    item: seedPaths[s],
                    bounds: getBounds(seedPaths[s]),
                    area: boundsArea(seedPaths[s]),
                    redPaths: []
                });
            } catch (seedErr) {
            }
        }
        if (seedInfos.length === 0) {
            return 0;
        }

        var redCandidates = collectRedStrokePathsFromDocumentInBounds(doc, expandBounds(allBounds, pad));
        for (var r = 0; r < redCandidates.length; r++) {
            var redBounds = null;
            try {
                redBounds = getBounds(redCandidates[r]);
            } catch (redErr) {
                continue;
            }

            var bestSeed = null;
            var bestScore = 999999999;
            for (s = 0; s < seedInfos.length; s++) {
                var seedScope = expandBounds(seedInfos[s].bounds, pad);
                var intersects = boundsIntersect(redBounds, seedScope);
                var score = boundsCenterDistanceScore(redBounds, seedInfos[s].bounds) * 20 +
                    boundsDeltaScore(redBounds, seedInfos[s].bounds);
                if (!intersects) {
                    score += 1000000;
                }
                if (score < bestScore) {
                    bestSeed = seedInfos[s];
                    bestScore = score;
                }
            }
            if (bestSeed) {
                bestSeed.redPaths.push(redCandidates[r]);
            }
        }

        for (s = 0; s < seedInfos.length; s++) {
            var redPaths = seedInfos[s].redPaths;
            if (redPaths.length === 0) {
                continue;
            }
            if (redPaths.length === 1) {
                keep.push(redPaths[0]);
                continue;
            }

            var best = chooseBestCreatedOffsetForSeed(redPaths, [], seedInfos[s].bounds, seedInfos[s].area, true);
            if (!best) {
                best = chooseBestCreatedOffsetForSeed(redPaths, [], seedInfos[s].bounds, seedInfos[s].area, false);
            }
            if (best) {
                keep.push(best);
            }
            for (r = 0; r < redPaths.length; r++) {
                if (redPaths[r] !== best && !containsItem(remove, redPaths[r])) {
                    remove.push(redPaths[r]);
                }
            }
        }

        var removed = removeItems(remove);
        if (keep.length > 0) {
            selectItems(doc, keep);
        }
        return removed;
    }

    function collectBorderStrokeSeeds(items) {
        var blackPaths = collectBlackStrokePathsFromItems(items);
        if (blackPaths.length <= 1) {
            return blackPaths;
        }

        var largest = null;
        var largestArea = -1;
        for (var i = 0; i < blackPaths.length; i++) {
            try {
                var area = boundsArea(blackPaths[i]);
                if (area > largestArea) {
                    largest = blackPaths[i];
                    largestArea = area;
                }
            } catch (err) {
            }
        }
        if (!largest || largestArea <= 0) {
            return blackPaths;
        }

        return [largest];
    }

    function filterLikelyBorderSeeds(blackPaths) {
        if (blackPaths.length <= 1) {
            return blackPaths;
        }

        var largestArea = -1;
        var areas = [];
        for (var i = 0; i < blackPaths.length; i++) {
            try {
                var area = boundsArea(blackPaths[i]);
                areas.push(area);
                if (area > largestArea) {
                    largestArea = area;
                }
            } catch (err) {
                areas.push(0);
            }
        }
        if (largestArea <= 0) {
            return blackPaths;
        }

        var seeds = [];
        var minArea = largestArea * 0.18;
        for (i = 0; i < blackPaths.length; i++) {
            if (areas[i] >= minArea) {
                seeds.push(blackPaths[i]);
            }
        }
        return seeds.length > 0 ? seeds : blackPaths;
    }

    function collectAllBorderStrokeSeeds(items) {
        return filterLikelyBorderSeeds(collectBlackStrokePathsFromItems(items));
    }

    function collectAllBorderStrokeSeedsFromDocumentInBounds(doc, bounds) {
        return filterLikelyBorderSeeds(collectBlackStrokePathsFromDocumentInBounds(doc, bounds));
    }

    function collectAllBorderStrokeSeedsFromDocument(doc) {
        var paths = [];
        for (var i = 0; i < doc.pageItems.length; i++) {
            if (isDocumentRoot(doc.pageItems[i])) { collectBlackStrokePaths(doc.pageItems[i], paths); }
        }
        return filterLikelyBorderSeeds(paths);
    }

    function collectBlackStrokePathsFromDocumentInBounds(doc, bounds) {
        var out = [];
        for (var i = 0; i < doc.pageItems.length; i++) {
            if (!isDocumentRoot(doc.pageItems[i])) { continue; }
            var paths = [];
            collectPaths(doc.pageItems[i], paths);
            for (var p = 0; p < paths.length; p++) {
                try {
                    if (isNearBlackStroke(paths[p]) && boundsIntersect(getBounds(paths[p]), bounds)) {
                        out.push(paths[p]);
                    }
                } catch (err) {
                }
            }
        }
        return out;
    }

    function collectSelectedItemsInBounds(doc, bounds) {
        var out = [];
        if (!doc.selection) {
            return out;
        }
        for (var i = 0; i < doc.selection.length; i++) {
            try {
                if (boundsIntersect(getBounds(doc.selection[i]), bounds)) {
                    out.push(doc.selection[i]);
                }
            } catch (err) {
            }
        }
        return out;
    }

    function selectSameFillStrokeInBounds(doc, seedPaths, bounds) {
        if (!seedPaths || seedPaths.length === 0) {
            return [];
        }
        selectItems(doc, seedPaths);
        app.executeMenuCommand("Find Fill & Stroke menu item");
        var selected = collectSelectedItemsInBounds(doc, bounds);
        if (selected.length === 0) {
            return [];
        }
        selectItems(doc, selected);
        return selected;
    }

    function selectSameFillStroke(doc, seedPaths) {
        if (!seedPaths || seedPaths.length === 0) {
            return [];
        }
        selectItems(doc, seedPaths);
        app.executeMenuCommand("Find Fill & Stroke menu item");
        return collectPathsFromSelection(doc);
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

    function ungroupSelectionLimited(doc) {
        for (var depth = 0; depth < MAX_UNGROUP_DEPTH; depth++) {
            var before = doc.selection ? doc.selection.length : 0;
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

    function setSelectionToRedStroke(doc) {
        var red = makeRedStrokeColor();
        var paths = collectPathsFromSelection(doc);
        for (var i = 0; i < paths.length; i++) {
            try {
                paths[i].filled = false;
                paths[i].fillColor = new NoColor();
            } catch (fillErr) {
            }
            try {
                paths[i].stroked = true;
                paths[i].strokeColor = red;
            } catch (strokeErr) {
            }
        }
    }

    function setSelectionToBlackStroke(doc) {
        var black = makeBlackStrokeColor();
        var paths = collectPathsFromSelection(doc);
        for (var i = 0; i < paths.length; i++) {
            try {
                paths[i].filled = false;
                paths[i].fillColor = new NoColor();
            } catch (fillErr) {
            }
            try {
                paths[i].stroked = true;
                paths[i].strokeColor = black;
            } catch (strokeErr) {
            }
        }
    }

    function clearSelectedScopeBlackStroke(doc, scopeItems) {
        var blackPaths = collectBlackStrokePathsFromItems(scopeItems);
        if (blackPaths.length === 0) {
            return 0;
        }
        selectItems(doc, blackPaths);
        try {
            app.executeMenuCommand("clear");
        } catch (clearErr) {
            for (var r = blackPaths.length - 1; r >= 0; r--) {
                try {
                    blackPaths[r].remove();
                } catch (removeErr) {
                }
            }
        }
        return blackPaths.length;
    }

    function clearBlackStrokeInBounds(doc, bounds) {
        var blackPaths = collectBlackStrokePathsFromDocumentInBounds(doc, bounds);
        if (blackPaths.length === 0) {
            return 0;
        }
        selectItems(doc, blackPaths);
        try {
            app.executeMenuCommand("clear");
        } catch (clearErr) {
            for (var r = blackPaths.length - 1; r >= 0; r--) {
                try {
                    blackPaths[r].remove();
                } catch (removeErr) {
                }
            }
        }
        return blackPaths.length;
    }

    function continueCleanupFromRedSelection(doc, scopeItems, offsetMm) {
        var redPaths = collectRedStrokePathsFromItems(scopeItems);
        if (redPaths.length === 0) {
            return null;
        }
        var redBounds = unionBoundsFromItems(redPaths);
        if (!redBounds) {
            return null;
        }
        ungroupSelectionLimited(doc);
        var cleanupBounds = expandBounds(redBounds, Math.abs(mmToPt(offsetMm)) * 3 + 12);
        var removed = clearBlackStrokeInBounds(doc, cleanupBounds);
        selectItems(doc, redPaths);
        if (removed === 0) {
            throw new Error("当前选中的是第五步红线，但附近没有找到要删除的黑色描边。请确认黑色外框还在红线附近。");
        }
        return {
            processed: 1,
            removed: removed,
            continuedFromRed: true
        };
    }

    function outlineSelectedStrokes(doc) {
        try {
            app.executeMenuCommand("Live Outline Stroke");
            ungroupSelectionLimited(doc);
            return;
        } catch (liveOutlineErr) {
        }
        try {
            app.executeMenuCommand("OffsetPath v22");
            ungroupSelectionLimited(doc);
            return;
        } catch (offsetPathOutlineErr) {
        }
        try {
            app.executeMenuCommand("outline");
            ungroupSelectionLimited(doc);
            return;
        } catch (outlineErr) {
        }
        try {
            app.executeMenuCommand("expandStyle");
            ungroupSelectionLimited(doc);
        } catch (expandErr) {
        }
    }

    function mergeKeyholeScopeItems(doc, scopeItems, offsetMm) {
        var bounds = unionBoundsFromItems(scopeItems);
        if (!bounds) {
            return {
                processed: 0,
                removed: 0
            };
        }
        var cleanupBounds = expandBounds(bounds, Math.abs(mmToPt(offsetMm)) + 6);
        var borderSeeds = collectBorderStrokeSeeds(scopeItems);
        if (borderSeeds.length === 0) {
            throw new Error(noBlackStrokeMessage(scopeItems));
        }
        var samePaths = selectSameFillStrokeInBounds(doc, [borderSeeds[0]], cleanupBounds);
        if (samePaths.length === 0) {
            return {
                processed: 0,
                removed: 0
            };
        }
        try {
            runPathfinderUniteAction();
        } catch (pathfinderErr) {
            throw new Error("路径查找器联集失败：" + pathfinderErr.message);
        }
        runOffsetAction(offsetMm);
        var expandedPaths = keepLikelyFinalSelection(doc);
        runOffsetAction(-offsetMm);
        keepInsetRelativeToExpandedSelection(doc, expandedPaths);
        setSelectionToRedStroke(doc);
        ungroupSelectionLimited(doc);
        return {
            processed: 1,
            removed: clearBlackStrokeInBounds(doc, cleanupBounds) + clearSelectedScopeBlackStroke(doc, scopeItems)
        };
    }

    function mergeKeyholeBorderSeed(doc, seedPath, offsetMm) {
        var bounds = getBounds(seedPath);
        var cleanupBounds = expandBounds(bounds, Math.abs(mmToPt(offsetMm)) + 6);
        var samePaths = selectSameFillStrokeInBounds(doc, [seedPath], cleanupBounds);
        if (samePaths.length === 0) {
            return {
                processed: 0,
                removed: 0
            };
        }
        try {
            runPathfinderUniteAction();
        } catch (pathfinderErr) {
            throw new Error("路径查找器联集失败：" + pathfinderErr.message);
        }
        runOffsetAction(offsetMm);
        var expandedPaths = keepLikelyFinalSelection(doc);
        runOffsetAction(-offsetMm);
        keepInsetRelativeToExpandedSelection(doc, expandedPaths);
        setSelectionToRedStroke(doc);
        ungroupSelectionLimited(doc);
        return {
            processed: 1,
            removed: clearBlackStrokeInBounds(doc, cleanupBounds)
        };
    }

    function mergeKeyholesBatch(doc, borderSeeds, offsetMm) {
        if (!borderSeeds || borderSeeds.length === 0) {
            return {
                processed: 0,
                removed: 0,
                samePathCount: 0
            };
        }
        var bounds = unionBoundsFromItems(borderSeeds);
        if (!bounds) {
            return {
                processed: 0,
                removed: 0,
                samePathCount: 0
            };
        }

        var cleanupBounds = expandBounds(bounds, Math.abs(mmToPt(offsetMm)) + 18);
        var samePaths = selectSameFillStrokeInBounds(doc, [borderSeeds[0]], cleanupBounds);
        if (samePaths.length === 0) {
            return {
                processed: 0,
                removed: 0,
                samePathCount: 0
            };
        }
        try {
            runPathfinderUniteAction();
        } catch (pathfinderErr) {
            throw new Error("路径查找器联集失败：" + pathfinderErr.message);
        }
        runOffsetAction(offsetMm);
        var expandedPaths = keepLikelyBatchFinalSelection(doc);
        var beforeInsetPaths = collectPathsFromDocument(doc);
        runOffsetAction(-offsetMm);
        var insetPaths = keepNewBatchOffsetSelectionClosestToSeeds(doc, beforeInsetPaths, borderSeeds, expandedPaths);
        setSelectionToRedStroke(doc);
        ungroupSelectionLimited(doc);
        var removedDuplicateRed = clearDuplicateRedStrokesForSeeds(doc, borderSeeds, offsetMm);
        return {
            processed: Math.max(borderSeeds.length, insetPaths.length),
            removed: clearBlackStrokeInBounds(doc, cleanupBounds) + removedDuplicateRed,
            samePathCount: samePaths.length
        };
    }

    function runMergeBaseStand(opts, status) {
        var selection = opts && typeof opts.sourceItems !== "undefined" ? opts.sourceItems : getCurrentSelection();
        var doc = opts && opts.document ? opts.document : getCurrentDocument(selection);
        if (!doc) {
            throw new Error("请先打开 Illustrator 文档。");
        }
        if (!selection || selection.length === 0) {
            throw new Error("请先选中一条底座线作为种子。");
        }

        var selectionItems = [];
        for (var s = 0; s < selection.length; s++) {
            selectionItems.push(selection[s]);
        }
        var selectionBounds = unionBoundsFromItems(selectionItems);
        if (!selectionBounds) {
            throw new Error("无法读取当前选区范围。");
        }
        var scopeBounds = expandBounds(selectionBounds, 12);
        var seedPaths = collectPathsFromSelection(doc);
        if (seedPaths.length === 0) {
            throw new Error("当前选区里没有可用路径。请选中底座线。");
        }

        var basePaths = selectSameFillStrokeInBounds(doc, seedPaths, scopeBounds);
        if (basePaths.length === 0) {
            throw new Error("第一步没有选到底座同填色同描边路径。");
        }

        setSelectionToBlackStroke(doc);
        var blackSeed = collectPathsFromSelection(doc);
        if (blackSeed.length === 0) {
            throw new Error("底座线改黑后没有可用路径。");
        }

        var allBlackPaths = selectSameFillStrokeInBounds(doc, [blackSeed[0]], scopeBounds);
        if (allBlackPaths.length === 0) {
            throw new Error("没有选到同样黑色描边路径。");
        }

        try {
            runPathfinderUniteAction();
        } catch (pathfinderErr) {
            throw new Error("底座路径查找器联集失败：" + pathfinderErr.message);
        }
        ungroupSelectionLimited(doc);
        if (!opts.batchMode) { app.redraw(); }
        if (status) {
            status.text = "状态：合并底座完成。底座线改黑 " + basePaths.length + " 条，参与联集 " + allBlackPaths.length + " 条。";
        }
    }

    function runMergeKeyhole(opts, status) {
        opts = opts || {};
        var offsetMm = isNaN(Number(opts.offsetMm)) ? DEFAULT_OFFSET_MM : Number(opts.offsetMm);
        if (offsetMm === 0) {
            throw new Error("偏移路径不能为 0。");
        }

        var selection = typeof opts.sourceItems !== "undefined" ? opts.sourceItems : getCurrentSelection();
        var doc = opts.document || getCurrentDocument(selection);
        if (!doc) {
            throw new Error("请先打开 Illustrator 文档。");
        }
        if (!selection || selection.length === 0) {
            throw new Error("请先选中一个黑色外线或钥匙孔外圆。");
        }

        var scopeItems = [];
        for (var s = 0; s < selection.length; s++) {
            scopeItems.push(selection[s]);
        }

        var processed = 0;
        var removed = 0;
        var skipped = 0;
        var lastError = null;
        var foundBorders = 0;

        var selectionBounds = unionBoundsFromItems(scopeItems);
        var cachedBounds = $.global[LAST_SCOPE_BOUNDS_KEY];
        if (scopeItems.length === 1 && cachedBounds) {
            try {
                if (boundsCenterInside(getBounds(scopeItems[0]), cachedBounds)) {
                    selectionBounds = cloneBounds(cachedBounds);
                }
            } catch (cachedErr) {
            }
        }
        var borderSeeds = selectionBounds ?
            collectAllBorderStrokeSeedsFromDocumentInBounds(doc, expandBounds(selectionBounds, Math.abs(mmToPt(offsetMm)) + 18)) :
            collectAllBorderStrokeSeeds(scopeItems);
        if (borderSeeds.length <= 1) {
            var selectedBorderSeeds = collectAllBorderStrokeSeeds(scopeItems);
            if (selectedBorderSeeds.length > borderSeeds.length) {
                borderSeeds = selectedBorderSeeds;
            }
        }
        foundBorders = borderSeeds.length;
        if (borderSeeds.length > 1) {
            try {
                var batchResult = mergeKeyholesBatch(doc, borderSeeds, offsetMm);
                if (batchResult && batchResult.processed > 0) {
                    processed += batchResult.processed;
                    removed += batchResult.removed;
                } else {
                    skipped += borderSeeds.length;
                }
            } catch (batchErr) {
                throw batchErr;
            }
        } else if (borderSeeds.length > 0) {
            for (var b = 0; b < borderSeeds.length; b++) {
                try {
                    var seedResult = mergeKeyholeBorderSeed(doc, borderSeeds[b], offsetMm);
                    if (seedResult && seedResult.processed > 0) {
                        processed += seedResult.processed;
                        removed += seedResult.removed;
                    } else {
                        skipped++;
                    }
                } catch (seedErr) {
                    skipped++;
                    lastError = seedErr;
                }
            }
        } else {
            try {
                var result = continueCleanupFromRedSelection(doc, scopeItems, offsetMm);
                if (result && result.processed > 0) {
                    processed += result.processed;
                    removed += result.removed;
                } else {
                    skipped++;
                }
            } catch (itemErr) {
                skipped++;
                lastError = itemErr;
            }
        }

        if (processed === 0) {
            if (lastError) {
                throw lastError;
            }
            throw new Error(noBlackStrokeMessage(scopeItems));
        }
        if (opts.batchStrict && skipped > 0) { throw Error("轮廓合并存在跳过项，已停止保存成品"); }
        if (!opts.batchMode) { app.redraw(); }
        $.global[LAST_SCOPE_BOUNDS_KEY] = null;
        if (status) {
            status.text = "状态：完成。找到边框 " + foundBorders + " 个，处理 " + processed + " 个，偏移 " + offsetMm + " mm，清除黑线 " + removed + " 个" + (skipped > 0 ? "，跳过 " + skipped + " 个。" : "。");
        }
    }

    function selectBorderSeedOnly(status) {
        var selection = getCurrentSelection();
        var doc = getCurrentDocument(selection);
        if (!doc) {
            throw new Error("请先打开 Illustrator 文档。");
        }
        if (!selection || selection.length === 0) {
            throw new Error("请先选中一个已打孔结果组。");
        }

        var bounds = unionBoundsFromItems(selection);
        var seeds = bounds ?
            collectAllBorderStrokeSeedsFromDocumentInBounds(doc, expandBounds(bounds, 18)) :
            collectAllBorderStrokeSeeds(selection);
        if (seeds.length <= 1) {
            var selectedSeeds = collectAllBorderStrokeSeeds(selection);
            if (selectedSeeds.length > seeds.length) {
                seeds = selectedSeeds;
            }
        }
        if (seeds.length === 0) {
            throw new Error(noBlackStrokeMessage(selection));
        }
        $.global[LAST_SCOPE_BOUNDS_KEY] = cloneBounds(bounds);
        selectItems(doc, [seeds[0]]);
        app.redraw();
        if (status) {
            status.text = "状态：已选中第一步边框线 1 条；可用相同填色描边批量处理 " + seeds.length + " 个。";
        }
    }

    function runFirstTwoSteps(opts, status) {
        opts = opts || {};
        var offsetMm = isNaN(Number(opts.offsetMm)) ? DEFAULT_OFFSET_MM : Number(opts.offsetMm);
        var selection = getCurrentSelection();
        var doc = getCurrentDocument(selection);
        if (!doc) {
            throw new Error("请先打开 Illustrator 文档。");
        }
        if (!selection || selection.length === 0) {
            throw new Error("请先选中一个已打孔结果组。");
        }

        var bounds = unionBoundsFromItems(selection);
        if (!bounds) {
            throw new Error("无法读取当前选区范围。");
        }

        var borderSeeds = collectBorderStrokeSeeds(selection);
        if (borderSeeds.length === 0) {
            throw new Error(noBlackStrokeMessage(selection));
        }
        selectItems(doc, borderSeeds);
        app.redraw();
        alert("已完成第 1 步前半段：选中主体边框线。\n点确定后执行：选择 > 相同 > 填色和描边。");

        var samePaths = selectSameFillStrokeInBounds(
            doc,
            borderSeeds,
            expandBounds(bounds, Math.abs(mmToPt(offsetMm)) + 6)
        );
        if (samePaths.length === 0) {
            throw new Error("第一步没有选到同填色同描边路径。");
        }

        try {
            runPathfinderUniteAction();
        } catch (pathfinderErr) {
            throw new Error("第二步路径查找器联集失败：" + pathfinderErr.message);
        }
        app.redraw();
        if (status) {
            status.text = "状态：前两步完成。第一步选同色同描边 " + samePaths.length + " 条，第二步已点联集。";
        }
        return {
            doc: doc,
            offsetMm: offsetMm,
            samePathCount: samePaths.length
        };
    }

    function selectFirstTwoStepsOnly(opts, status) {
        runFirstTwoSteps(opts, status);
    }

    function selectFirstFourStepsOnly(opts, status) {
        var result = runFirstTwoSteps(opts, status);
        runOffsetAction(result.offsetMm);
        var expandedPaths = keepLikelyFinalSelection(result.doc);
        runOffsetAction(-result.offsetMm);
        keepInsetRelativeToExpandedSelection(result.doc, expandedPaths);
        app.redraw();
        if (status) {
            status.text = "状态：前四步完成。第一步选同色同描边 " + result.samePathCount + " 条，第二步联集，第三/四步偏移 +/-" + result.offsetMm + " mm。";
        }
    }

    function selectFirstFiveStepsOnly(opts, status) {
        var result = runFirstTwoSteps(opts, status);
        runOffsetAction(result.offsetMm);
        var expandedPaths = keepLikelyFinalSelection(result.doc);
        runOffsetAction(-result.offsetMm);
        keepInsetRelativeToExpandedSelection(result.doc, expandedPaths);
        var paths = collectPathsFromSelection(result.doc);
        setSelectionToRedStroke(result.doc);
        app.redraw();
        if (status) {
            status.text = "状态：前五步完成。第五步改红当前选区 " + paths.length + " 条路径。";
        }
    }

    function diagnoseBlackStrokeSelection(status) {
        var selection = getCurrentSelection();
        if (!selection || selection.length === 0) {
            throw new Error("请先选中一个结果组。");
        }
        var paths = [];
        for (var i = 0; i < selection.length; i++) {
            collectPaths(selection[i], paths);
        }
        var stroked = 0;
        var nearBlack = 0;
        var sample = [];
        for (var p = 0; p < paths.length; p++) {
            var strokedText = "no";
            var colorText = "none";
            var nearText = "no";
            try {
                if (paths[p].stroked) {
                    stroked++;
                    strokedText = "yes";
                    colorText = colorSummary(paths[p].strokeColor);
                }
                if (isNearBlackStroke(paths[p])) {
                    nearBlack++;
                    nearText = "yes";
                }
            } catch (err) {
                colorText = "err";
            }
            if (sample.length < 6) {
                sample.push("#" + (p + 1) + " stroked=" + strokedText + " nearBlack=" + nearText + " color=" + colorText);
            }
        }
        if (status) {
            status.text = "诊断：选区 " + selection.length + " 项，路径 " + paths.length + " 条，描边 " + stroked + " 条，近黑 " + nearBlack + " 条。";
        }
        alert("黑线诊断\n选区项: " + selection.length + "\n路径: " + paths.length + "\n描边: " + stroked + "\n近黑: " + nearBlack + "\n\n样本:\n" + sample.join("\n"));
    }

    if ($.global.__ACRYLIC_LOAD_MERGE_API__) {
        $.global.__ACRYLIC_LOAD_MERGE_API__ = null;
        $.global.__ACRYLIC_MERGE_API__ = {
            keyhole: function (opts, status) {
                BATCH_VECTOR_OPS = opts.vectorOps || null; BATCH_PROGRESS_OPTIONS = opts;
                try { return runMergeKeyhole(opts, status); }
                finally { BATCH_VECTOR_OPS = null; BATCH_PROGRESS_OPTIONS = null; }
            },
            stand: function (opts, status) {
                BATCH_VECTOR_OPS = opts.vectorOps || null; BATCH_PROGRESS_OPTIONS = opts;
                try { return runMergeBaseStand(opts, status); }
                finally { BATCH_VECTOR_OPS = null; BATCH_PROGRESS_OPTIONS = null; }
            }
        };
        return;
    }

    if ($.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_OPTIONS__) {
        var runOptions = $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_OPTIONS__;
        $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_OPTIONS__ = null;
        try {
            var runStatus = { text: "" };
            if (runOptions && runOptions.mode === "selectSeed") {
                selectBorderSeedOnly(runStatus);
            } else if (runOptions && runOptions.mode === "firstTwoSteps") {
                selectFirstTwoStepsOnly(runOptions, runStatus);
            } else if (runOptions && runOptions.mode === "firstFourSteps") {
                selectFirstFourStepsOnly(runOptions, runStatus);
            } else if (runOptions && runOptions.mode === "firstFiveSteps") {
                selectFirstFiveStepsOnly(runOptions, runStatus);
            } else if (runOptions && runOptions.mode === "diagnoseBlack") {
                diagnoseBlackStrokeSelection(runStatus);
            } else if (runOptions && runOptions.mode === "mergeBaseStand") {
                runMergeBaseStand(runOptions, runStatus);
            } else {
                runMergeKeyhole(runOptions, runStatus);
            }
            $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_RESULT__ = runStatus.text || "状态：完成。";
        } catch (runErr) {
            $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_RESULT__ = "状态：失败 - " + runErr.message;
        }
        return;
    }

    function createPanel() {
        var w = new Window("palette", "合并操作");
        w.orientation = "column";
        w.alignChildren = "fill";
        w.spacing = 8;
        w.margins = 12;
        w.preferredSize.width = 280;

        var panel = w.add("panel", undefined, "合并设置");
        panel.orientation = "column";
        panel.alignChildren = "left";
        panel.margins = 12;

        var typeRow = panel.add("group");
        typeRow.orientation = "row";
        typeRow.alignChildren = ["left", "center"];
        typeRow.add("statictext", undefined, "合并类型:");
        var mergeType = typeRow.add("dropdownlist", undefined, ["合并钥匙孔", "合并底座"]);
        mergeType.selection = 0;

        var row = panel.add("group");
        row.orientation = "row";
        row.alignChildren = ["left", "center"];
        var offsetLabel = row.add("statictext", undefined, "偏移路径:");
        var offsetInput = row.add("edittext", undefined, String(DEFAULT_OFFSET_MM));
        offsetInput.characters = 6;
        var offsetUnit = row.add("statictext", undefined, "mm");

        var scopeText = panel.add("statictext", undefined, "操作范围: 当前选中同样黑色线");

        function quoteForScript(value) {
            return '"' + String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
        }

        function readOptions() {
            var isBase = mergeType.selection && mergeType.selection.text === "合并底座";
            var offsetMm = parseFloat(offsetInput.text);
            if (!isBase && isNaN(offsetMm)) {
                throw new Error("偏移路径不是有效数字。");
            }
            return {
                offsetMm: isNaN(offsetMm) ? DEFAULT_OFFSET_MM : offsetMm,
                mode: isBase ? "mergeBaseStand" : "merge"
            };
        }

        function optionsToSource(opts) {
            return "({offsetMm:" + Number(opts.offsetMm) + ",mode:" + quoteForScript(opts.mode || "merge") + "})";
        }

        var buttons = w.add("group");
        buttons.alignment = "right";
        var selectSeedButton = buttons.add("button", undefined, "选择边框线");
        var runButton = buttons.add("button", undefined, "执行合并");
        var closeButton = buttons.add("button", undefined, "关闭面板");
        var status = w.add("statictext", undefined, "状态：选择合并类型后执行。");
        status.characters = 30;

        function setButtonsEnabled(enabled) {
            var isBase = mergeType.selection && mergeType.selection.text === "合并底座";
            selectSeedButton.enabled = enabled && !isBase;
            runButton.enabled = enabled;
            closeButton.enabled = enabled;
        }

        function updateModeUi() {
            var isBase = mergeType.selection && mergeType.selection.text === "合并底座";
            offsetLabel.enabled = !isBase;
            offsetInput.enabled = !isBase;
            offsetUnit.enabled = !isBase;
            selectSeedButton.enabled = !isBase;
            scopeText.text = isBase ?
                "操作范围: 当前选中底座线所在范围，可批量。" :
                "操作范围: 当前选中同样黑色线";
            status.text = isBase ?
                "状态：选中一条或多条底座线后执行。" :
                "状态：选中结果组后可选择边框线或合并。";
            try {
                runButton.active = true;
            } catch (focusErr) {
            }
        }

        function runInIllustrator(opts) {
            var scriptFile = File($.fileName);
            if (typeof BridgeTalk === "undefined") {
                if (opts && opts.mode === "selectSeed") {
                    selectBorderSeedOnly(status);
                } else if (opts && opts.mode === "mergeBaseStand") {
                    runMergeBaseStand(opts, status);
                } else {
                    runMergeKeyhole(opts, status);
                }
                return;
            }

            setButtonsEnabled(false);
            var bt = new BridgeTalk();
            bt.target = "illustrator";
            bt.body = [
                "$.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_OPTIONS__ = " + optionsToSource(opts) + ";",
                "$.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_RESULT__ = '';",
                "$.evalFile(File(" + quoteForScript(scriptFile.fsName) + "));",
                "$.global.__AI_KEYCHAIN_MERGE_KEYHOLE_RUN_RESULT__;"
            ].join("\n");
            bt.onResult = function (result) {
                status.text = result && result.body ? result.body : "状态：完成。";
                setButtonsEnabled(true);
            };
            bt.onError = function (err) {
                status.text = "状态：失败 - " + (err && err.body ? err.body : "BridgeTalk 执行失败");
                setButtonsEnabled(true);
            };
            bt.send();
        }

        selectSeedButton.onClick = function () {
            try {
                status.text = "状态：正在选第一步边框...";
                var opts = readOptions();
                opts.mode = "selectSeed";
                runInIllustrator(opts);
            } catch (err) {
                status.text = "状态：失败 - " + err.message;
                setButtonsEnabled(true);
            }
        };

        mergeType.onChange = function () {
            updateModeUi();
        };
        try {
            mergeType.addEventListener("keydown", function (event) {
                if (event && event.keyName === "Space") {
                    try {
                        event.preventDefault();
                    } catch (preventErr) {
                    }
                    try {
                        runButton.active = true;
                    } catch (focusErr) {
                    }
                }
            });
        } catch (keyErr) {
        }

        runButton.onClick = function () {
            try {
                var opts = readOptions();
                status.text = opts.mode === "mergeBaseStand" ? "状态：正在合并底座..." : "状态：正在合并钥匙孔...";
                runInIllustrator(opts);
            } catch (err) {
                status.text = "状态：失败 - " + err.message;
                setButtonsEnabled(true);
            }
        };

        closeButton.onClick = function () {
            w.close();
            $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__ = null;
        };

        w.onClose = function () {
            $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__ = null;
        };

        updateModeUi();
        return w;
    }

    function createDialogFallback() {
        var w = new Window("dialog", "合并操作");
        w.orientation = "column";
        w.alignChildren = "fill";
        w.spacing = 8;
        w.margins = 12;
        w.add("statictext", undefined, "常驻面板打开失败，已改用普通窗口。");
        var closeButton = w.add("button", undefined, "关闭");
        closeButton.onClick = function () {
            w.close();
        };
        return w;
    }

    try {
        alert(ENTRY_ALERT_TEXT);

        if ($.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__) {
            try {
                $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__.show();
                $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__.active = true;
            } catch (reuseErr) {
                $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__ = null;
            }
        }

        if (!$.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__) {
            $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__ = createPanel();
            $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__.center();
            $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__.show();
        }
    } catch (panelErr) {
        $.global.__AI_KEYCHAIN_MERGE_KEYHOLE_PANEL__ = null;
        alert("常驻面板打开失败，将改用普通窗口。\n错误：" + panelErr.message);
        var dialog = createDialogFallback();
        dialog.center();
        dialog.show();
    }
}());
