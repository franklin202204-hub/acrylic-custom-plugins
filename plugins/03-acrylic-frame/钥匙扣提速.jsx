/* 同步调用旧脚本核心；临时文档只保留当前产品的生产线。 */
(function () {
    var root = File($.fileName).parent, workflow = null, merge = null, vectorOps = null, scratchCache = null, contourCache = null, successfulCacheHits = 0, ownerSequence = 0;
    // 仅在本次任务中使用。大小仅用于排除不可能相同的图片，命中仍由原缓存逐字节核对。
    var enabled=false, sizes={}, indexed=false, uniqueSkips=0, copied=0, fallback=0, copiedPoints=0, disableCopy=false;
    function indexSizes(groups) {
        for(var i=0;i<groups.length;i++){
            var g=groups[i]; if(g.selected===false)continue;
            for(var j=0;j<g.jobs.length;j++){
                var job=g.jobs[j]; if(job.route.kind!=="keychain")continue;
                try{
                    var n=Number(new File(job.front.path).length);
                    if(!(n>0))return;
                    sizes["$"+n]=(sizes["$"+n]||0)+1;
                }catch(ignore){return;}
            }
        }
        indexed=true;
    }
    function mayRepeat(path){
        if(indexed){
            try{if(sizes["$"+Number(new File(path).length)]===1){uniqueSkips++;return false;}}catch(ignore){}
        }
        return true;
    }
    function stage(opts, text) { if (typeof opts.onStage === "function") { opts.onStage(text); } }
    function loadContourCache() {
        if (contourCache) { return contourCache; }
        contourCache = $.global.__ACRYLIC_CONTOUR_CACHE__;
        if (!contourCache) {
            var file = new File(root.absoluteURI + "/" + encodeURIComponent("刀线缓存.jsx"));
            if (!file.exists) { throw Error("缺少刀线缓存.jsx，请完整解压新版包"); }
            $.evalFile(file); contourCache = $.global.__ACRYLIC_CONTOUR_CACHE__;
        }
        if (!contourCache || typeof contourCache.prepare !== "function" || typeof contourCache.find !== "function") { throw Error("刀线缓存模块加载失败"); }
        return contourCache;
    }
    function contourSignature(doc, artwork, opts, vectorOverride) {
        var vector = typeof vectorOverride === "boolean" ? vectorOverride : !!opts.fastVector;
        var values = ["center-frame-v2", opts.kind, opts.cutlineLongestMm, opts.offsetMm, opts.keyholeOuterMm, opts.keyholeInnerMm, !!opts.merge, vector, !!opts.autoFitContours, doc.documentColorSpace];
        var b = artwork.geometricBounds, i, keys = ["antiAliasing", "clippingMask", "colorModel", "convertSpotColors", "padding", "resolution", "transparency"];
        for (i = 0; i < 4; i++) { values.push(Number(b[i])); }
        values.push(artwork.opacity, artwork.blendingMode);
        for (i = 0; i < keys.length; i++) { values.push(String(doc.rasterEffectSettings[keys[i]])); }
        return values.join("|");
    }
    function loadVectorOps() {
        if (vectorOps) { return vectorOps; }
        if ($.global.__ACRYLIC_VECTOR_OPS__) {
            vectorOps = $.global.__ACRYLIC_VECTOR_OPS__;
            if (typeof vectorOps.offset === "function" && typeof vectorOps.unite === "function") { return vectorOps; }
            vectorOps = null;
        }
        var file = new File(root.absoluteURI + "/" + encodeURIComponent("矢量运算.jsx"));
        if (!file.exists) { throw Error("缺少矢量运算.jsx，请完整解压新版包"); }
        $.global.__ACRYLIC_VECTOR_OPS__ = null;
        $.evalFile(file);
        vectorOps = $.global.__ACRYLIC_VECTOR_OPS__;
        if (!vectorOps || typeof vectorOps.offset !== "function" || typeof vectorOps.unite !== "function") { throw Error("直接矢量运算模块加载失败"); }
        return vectorOps;
    }
    function load() {
        if (workflow && merge) { return; }
        var source = new File(root.fsName + "/keychain_workflow_fast.jsx");
        var mergeFile = new File(root.fsName + "/ai_keychain_merge_keyhole_impl.jsx");
        if (!source.exists || !mergeFile.exists) { throw Error("缺少旧脚本功能文件，请完整解压脚本包"); }
        try {
            $.global.__ACRYLIC_WORKFLOW_API__ = null;
            $.global.__ACRYLIC_LOAD_WORKFLOW_API__ = true;
            $.evalFile(source);
            workflow = $.global.__ACRYLIC_WORKFLOW_API__;
            $.global.__ACRYLIC_MERGE_API__ = null;
            $.global.__ACRYLIC_LOAD_MERGE_API__ = true;
            $.evalFile(mergeFile);
            merge = $.global.__ACRYLIC_MERGE_API__;
        } finally {
            $.global.__ACRYLIC_LOAD_WORKFLOW_API__ = null;
            $.global.__ACRYLIC_LOAD_MERGE_API__ = null;
        }
        if (!workflow || !merge) { throw Error("旧脚本自动化接口加载失败"); }
    }
    function snapshot(items) {
        var out = [], i, n;
        for (i = 0, n=items.length; i < n; i++) { out.push(items[i]); }
        return out;
    }
    function ownedScratch(space) {
        var doc = app.documents.add(space);
        var record = { doc: doc, marker: "__ACRYLIC_SCRATCH_" + new Date().getTime() + "_" + (++ownerSequence) + "_" + Math.floor(Math.random() * 1000000000) };
        try { doc.layers[0].name = record.marker; }
        catch (e) { try { doc.close(SaveOptions.DONOTSAVECHANGES); } catch (closeError) { e.stopBatch = true; e.message += "；关闭新建文档失败：" + closeError.message; } throw e; }
        return record;
    }
    var recycle={direct:0,scans:0,lookups:0,lookupMs:0,closeMs:0,closes:0};
    function liveScratch(record) {
        if(!record||!record.doc)return null;
        var start=new Date().getTime();
        recycle.lookups++;
        try{
            var docs=app.documents,n=docs.length,i,j,live,layers,uncertain=null;
            if(typeof n!=="number")throw Error("无法确认临时文档是否仍打开");
            // 先只比较文档引用，避免提前枚举汇总文档的所有图层。
            for(i=0;i<n;i++){
                try{if(docs[i]===record.doc){recycle.direct++;return record.doc;}}
                catch(e){uncertain=e;}
            }
            if(!record.marker)throw Error("巡边工作文档没有专属标记");
            recycle.scans++;
            var match=null;
            for(i=0;i<n;i++){
                try{
                    live=docs[i];layers=live.layers;
                    for(j=layers.length-1;j>=0;j--){
                        if(layers[j].name!==record.marker)continue;
                        if(match && match!==live)throw Error("多个文档使用相同巡边标记");
                        match=live;break;
                    }
                }catch(err){uncertain=err;}
            }
            if(uncertain)throw Error("无法安全确认临时文档状态："+uncertain.message);
            if(match)record.doc=match;
            return match;
        }finally{recycle.lookupMs+=new Date().getTime()-start;}
    }
    function closeOwned(live){
        var start=new Date().getTime();recycle.closes++;
        try{live.close(SaveOptions.DONOTSAVECHANGES);}
        finally{recycle.closeMs+=new Date().getTime()-start;}
    }
    function closeScratch(record) {
        if (!record || !record.doc) { return; }
        var live = liveScratch(record);
        if (!live) { record.doc = null; return; }
        try { closeOwned(live); }
        catch (firstError) {
            // 原生调用可能已关闭文档，或旧包装对象失效。重新查询，只重试本脚本标记的文档。
            live = liveScratch(record);
            if (live) {
                try {
                    if (typeof live.activate === "function") { live.activate(); } else { app.activeDocument = live; }
                    closeOwned(live);
                } catch (retryError) {
                    if (!liveScratch(record)) { record.doc = null; return; }
                    throw Error(firstError.message + "；重新获取文档后关闭仍失败：" + retryError.message);
                }
            }
        }
        record.doc = null;
    }
    function cleanup() {
        if (!scratchCache) { return; }
        try { closeScratch(scratchCache.owner); }
        catch (e) { e.stopBatch = true; throw e; }
        scratchCache = null;
    }
    function cachedScratch(space, opts) {
        if (scratchCache && (scratchCache.space !== space || scratchCache.uses >= 12)) {
            stage(opts, "回收巡边工作文档"); cleanup();
        }
        if (scratchCache) {
            stage(opts, "巡边复用-切换工作文档");
            var doc = scratchCache.doc;
            try {
                if (typeof doc.activate === "function") { doc.activate(); } else { app.activeDocument = doc; }
                doc.selection = null;
                stage(opts,"巡边复用-清理工作层");
                var oldLayers=snapshot(doc.layers),fresh=null,li;
                for(li=0;li<oldLayers.length;li++){
                    var candidate=oldLayers[li];
                    if(candidate.name===scratchCache.owner.marker && candidate.visible && !candidate.locked && !candidate.layers.length && !candidate.pageItems.length){
                        fresh=candidate;lightReset++;break;
                    }
                }
                if(!fresh){fresh=doc.layers.add();fresh.name=scratchCache.owner.marker;}
                doc.activeLayer=fresh;
                for(li=0;li<oldLayers.length;li++){
                    if(oldLayers[li]===fresh)continue;
                    if(oldLayers[li].locked)oldLayers[li].locked=false;
                    oldLayers[li].remove();
                }
                if (doc.layers.length !== 1 || doc.pageItems.length) { throw Error("巡边工作文档清理不完整"); }
            } catch (resetError) {
                if(resetError.stopBatch)throw resetError;
                cleanup();
                stage(opts, "巡边工作文档清理异常，重新新建文档");
                var replacement = ownedScratch(space);
                scratchCache = { doc: replacement.doc, owner: replacement, space: space, uses: 0 };
            }
        } else {
            stage(opts, "创建可复用巡边文档");
            var created = ownedScratch(space);
            scratchCache = { doc: created.doc, owner: created, space: space, uses: 0 };
        }
        scratchCache.uses++;
        return scratchCache.owner;
    }
    function select(doc, items) {
        if(app.activeDocument!==doc){
            if (typeof doc.activate === "function") { doc.activate(); } else { app.activeDocument = doc; }
        }
        doc.selection = null;
        try { doc.selection = items; } catch (e) { for (var i = 0; i < items.length; i++) { items[i].selected = true; } }
    }
    function alignTo(item, bounds) {
        var actual = item.geometricBounds;
        item.translate(bounds[0] - actual[0], bounds[1] - actual[1]);
    }
    function frameOf(item) {
        var b = item.geometricBounds;
        return [Number(b[0]), Number(b[1]), Number(b[2]), Number(b[3])];
    }
    function synchronizeArtwork(item, frame) {
        var before = frameOf(item), width = frame[2] - frame[0], height = frame[1] - frame[3];
        var rx = width / (before[2] - before[0]), ry = height / (before[1] - before[3]);
        if (!isFinite(rx) || !isFinite(ry) || rx <= 0 || ry <= 0 || Math.abs(rx - ry) > Math.max(rx, ry) * 0.001) { throw Error("图片与巡边参照框的宽高比不一致，未保存此项"); }
        if (Math.abs(rx - 1) > 0.000001) { item.resize(rx * 100, rx * 100, true, true, true, true, rx * 100, Transformation.CENTER); }
        alignTo(item, frame);
        var after = frameOf(item);
        for (var i = 0; i < 4; i++) { if (Math.abs(after[i] - frame[i]) > 0.05) { throw Error("图片未能回到巡边参照框，未保存此项"); } }
    }
    function traceProduct(doc, source, opts, directOps) {
        return workflow.trace({
            resizeEnabled: false, preserveLayout: true,
            targetMm: 0, mode: "longest", spacingMm: 0, itemsPerRow: 1,
            offsetMm: opts.offsetMm, opacity: 100, xShiftMm: 0, yShiftMm: 0,
            vectorOps: directOps, onStage: opts.onStage, batchMode: true,
            document: doc, sourceItems: [source]
        });
    }
    function fitTracedProduct(doc, traced, opts, directOps) {
        var totalScale = 1, target = Number(opts.cutlineLongestMm), offset = Number(opts.offsetMm), tolerance = 0.3;
        for (var attempt = 0; attempt < 4; attempt++) {
            if (!traced || traced.cutlines.length !== 1 || traced.artwork.length !== 1) { throw Error("当前自动化仅支持一个产品主体，巡边结果须为一个外轮廓"); }
            if (!target) { return { traced: traced, scale: totalScale }; }
            stage(opts, "校验巡边主体尺寸");
            var b = traced.cutlines[0].geometricBounds;
            var actual = Math.max(b[2] - b[0], b[1] - b[3]) * 25.4 / 72;
            if (!isFinite(actual) || actual <= 0) { throw Error("巡边主体没有有效尺寸"); }
            if (Math.abs(actual - target) <= tolerance) { return { traced: traced, scale: totalScale }; }
            if (!opts.autoFitContours || attempt === 3) {
                throw Error("巡边主体尺寸校验失败：要求 " + target + "mm，实际 " + actual.toFixed(2) + "mm" + (opts.autoFitContours ? "；自动校正后仍未达标" : "；未启用实际轮廓尺寸校正") + "。未保存此项");
            }
            var effective = actual - 2 * offset, wanted = target - 2 * offset;
            var ratio = wanted / effective;
            if (effective <= 0 || wanted <= 0 || !isFinite(ratio) || totalScale * ratio < 0.2 || totalScale * ratio > 5) { throw Error("实际图案留白或轮廓异常，无法在合理比例内校正主体尺寸"); }
            stage(opts, "按实际主体校正：" + actual.toFixed(2) + "mm → " + target + "mm，重新巡边");
            var art = traced.artwork[0];
            var priorFrame = frameOf(art), centerX = (priorFrame[0] + priorFrame[2]) / 2, centerY = (priorFrame[1] + priorFrame[3]) / 2;
            traced.cutlines[0].remove();
            art.resize(ratio * 100, ratio * 100, true, true, true, true, ratio * 100, Transformation.CENTER);
            var resizedFrame = frameOf(art);
            art.translate(centerX - (resizedFrame[0] + resizedFrame[2]) / 2, centerY - (resizedFrame[1] + resizedFrame[3]) / 2);
            totalScale *= ratio;
            select(doc, [art]);
            traced = traceProduct(doc, art, opts, directOps);
        }
        throw Error("巡边主体尺寸校正未完成");
    }
    // 展开/联集会替换原生对象。只在临时文档仍激活时读取最终几何；
    // 先完整读取原始几何供回退。临时引用只在单件传递时使用，不进入缓存。
    function pair(value) {
        var out = [Number(value[0]), Number(value[1])];
        if (!isFinite(out[0]) || !isFinite(out[1])) { throw Error("刀线含无效坐标"); }
        return out;
    }
    function colorData(color) {
        var data = { type: color.typename }, keys, i;
        if (data.type === "RGBColor") { keys = ["red", "green", "blue"]; }
        else if (data.type === "CMYKColor") { keys = ["cyan", "magenta", "yellow", "black"]; }
        else if (data.type === "GrayColor") { keys = ["gray"]; }
        else { throw Error("生产刀线含不支持的颜色类型：" + data.type); }
        for (i = 0; i < keys.length; i++) { data[keys[i]] = Number(color[keys[i]]); }
        return data;
    }
    function makeColor(data) {
        var color, keys, i;
        if (data.type === "RGBColor") { color = new RGBColor(); keys = ["red", "green", "blue"]; }
        else if (data.type === "CMYKColor") { color = new CMYKColor(); keys = ["cyan", "magenta", "yellow", "black"]; }
        else { color = new GrayColor(); keys = ["gray"]; }
        for (i = 0; i < keys.length; i++) { color[keys[i]] = data[keys[i]]; }
        return color;
    }
    function readContour(item, depth) {
        if (depth > 64) { throw Error("生产刀线嵌套过深"); }
        var data = { type: item.typename, name: item.name, opacity: item.opacity }, i, p, child;
        if (data.type === "PathItem") {
            if (item.clipping || item.guides) { throw Error("生产结果含剪切路径或参考线，未保存此项"); }
            data.closed = item.closed; data.evenodd = item.evenodd; data.polarity = item.polarity;
            data.filled = item.filled; data.stroked = item.stroked;
            if (data.filled) { data.fill = colorData(item.fillColor); data.fillOverprint = item.fillOverprint; }
            if (data.stroked) {
                data.stroke = colorData(item.strokeColor); data.strokeWidth = item.strokeWidth;
                data.strokeCap = item.strokeCap; data.strokeJoin = item.strokeJoin;
                data.strokeMiterLimit = item.strokeMiterLimit; data.strokeOverprint = item.strokeOverprint;
                // 原生写入接口要求 Array；实线用 []。按数字下标读，避免枚举数组的 length。
                data.strokeDashOffset = item.strokeDashOffset; data.dashes = [];
                var dashes = item.strokeDashes || [];
                for (var d = 0; typeof dashes[d] !== "undefined"; d++) {
                    var dash = Number(dashes[d]);
                    if (!isFinite(dash) || dash < 0) { throw Error("生产刀线含无效虚线参数"); }
                    data.dashes.push(dash);
                }
            }
            var b = item.geometricBounds;
            data.bounds = [Number(b[0]), Number(b[1]), Number(b[2]), Number(b[3])];
            data.points = [];
            var pts=item.pathPoints, count=pts.length;
            for (i = 0; i < count; i++) {
                p = pts[i];
                data.points.push({ anchor: pair(p.anchor), left: pair(p.leftDirection), right: pair(p.rightDirection), type: p.pointType });
            }
            if (data.points.length < 2) { throw Error("生产刀线路径不足两个节点"); }
        } else if (data.type === "GroupItem" || data.type === "CompoundPathItem") {
            if (data.type === "GroupItem" && item.clipped) { throw Error("生产刀线不能是剪切组"); }
            data.children = [];
            var all = snapshot(data.type === "GroupItem" ? item.pageItems : item.pathItems);
            for (i = 0; i < all.length; i++) {
                child = all[i];
                if (child.parent === item && !child.hidden) { data.children.push(readContour(child, depth + 1)); }
            }
            if (!data.children.length) { throw Error("生产结果含空编组或空复合路径"); }
            data.bounds = frameOf(item);
        } else { throw Error("生产结果中残留非刀线对象：" + data.type); }
        return data;
    }
    function readContours(doc) {
        var out = [];
        function visit(layer, depth) {
            if (depth > 64) { throw Error("生产图层嵌套过深"); }
            if (!layer.visible) { return; }
            var all = snapshot(layer.pageItems), children = snapshot(layer.layers), i;
            for (i = 0; i < all.length; i++) {
                if (all[i].parent === layer && !all[i].hidden) { out.push(readContour(all[i], 0)); }
            }
            for (i = 0; i < children.length; i++) { visit(children[i], depth + 1); }
        }
        var layers = snapshot(doc.layers);
        for (var i = 0; i < layers.length; i++) { visit(layers[i], 0); }
        if (!out.length) { throw Error("临时文档未生成生产刀线"); }
        return out;
    }
    function writeContour(parent, data, checks) {
        var item, i;
        if (data.type === "PathItem") {
            item = parent.pathItems.add();
            var anchors = [];
            for (i = 0; i < data.points.length; i++) { anchors.push(data.points[i].anchor); }
            item.setEntirePath(anchors);
            var written=item.pathPoints;
            item.closed = data.closed; item.evenodd = data.evenodd; item.polarity = data.polarity;
            for (i = 0; i < data.points.length; i++) {
                var p = written[i], source = data.points[i];
                p.pointType = source.type; p.leftDirection = source.left; p.rightDirection = source.right;
            }
            item.filled = data.filled; item.stroked = data.stroked;
            if (data.filled) { item.fillColor = makeColor(data.fill); item.fillOverprint = data.fillOverprint; }
            if (data.stroked) {
                item.strokeColor = makeColor(data.stroke); item.strokeWidth = data.strokeWidth;
                item.strokeCap = data.strokeCap; item.strokeJoin = data.strokeJoin;
                item.strokeMiterLimit = data.strokeMiterLimit; item.strokeOverprint = data.strokeOverprint;
                item.strokeDashes = data.dashes; item.strokeDashOffset = data.strokeDashOffset;
            }
            checks.push({ item: item, data: data });
        } else {
            item = data.type === "GroupItem" ? parent.groupItems.add() : parent.compoundPathItems.add();
            for (i = data.children.length - 1; i >= 0; i--) { writeContour(item, data.children[i], checks); }
        }
        item.name = data.name; item.opacity = data.opacity;
        return item;
    }
    function checkContours(checks) {
        for (var i = 0; i < checks.length; i++) {
            var item = checks[i].item, data = checks[i].data, actual = item.geometricBounds;
            if (item.pathPoints.length !== data.points.length || item.closed !== data.closed) { throw Error("刀线传递后节点数或闭合状态不一致"); }
            for (var j = 0; j < 4; j++) {
                if (!isFinite(Number(actual[j])) || Math.abs(Number(actual[j]) - data.bounds[j]) > 0.05) { throw Error("刀线传递后位置或尺寸不一致，未保存此项"); }
            }
        }
    }
    var localFallbacks=0, copyReason="", lightReset=0, skippedSettings=0;
    // 只处理无需写入缓存的单件。源路径仍在激活的巡边文档内，整组传递失败可重新完整读取。
    function sampledTransfer(scratch,doc,layer,opts){
        var sourceCheck=false,top=[],samples=[],coords=[],points=0,temporary=null,copiedGroup=null;
        function inspect(item,depth){
            if(depth>64||item.hidden||item.locked)throw Error("特殊对象使用完整读取");
            var kind=item.typename,b=frameOf(item),row=[kind,item.opacity],i;
            coords.push(b[0],b[1],b[2],b[3]);
            if(kind==="PathItem"){
                if(item.clipping||item.guides)throw Error("不支持剪切路径和参考线");
                var pts=item.pathPoints,n=pts.length;
                if(n<2)throw Error("节点过少");
                points+=n;
                var closed=item.closed,filled=item.filled,stroked=item.stroked;
                row.push(n,closed,item.polarity,item.evenodd,filled,stroked);
                function color(c){
                    var v=colorData(c);
                    row.push(v.type,v.red,v.green,v.blue,v.cyan,v.magenta,v.yellow,v.black,v.gray);
                }
                if(filled){color(item.fillColor);row.push(item.fillOverprint);}
                if(stroked){color(item.strokeColor);row.push(item.strokeWidth,item.strokeCap,item.strokeJoin,item.strokeMiterLimit,item.strokeOverprint,item.strokeDashOffset,String(item.strokeDashes));}
                var count=Math.min(n,9);
                for(i=0;i<count;i++){
                    var q=pts[Math.floor((n-1)*i/(count-1))];
                    var a0=pair(q.anchor),a1=pair(q.leftDirection),a2=pair(q.rightDirection);
                    row.push(q.pointType);coords.push(a0[0],a0[1],a1[0],a1[1],a2[0],a2[1]);
                }
                samples.push(row.join("|"));
                return {type:kind,bounds:b,closed:closed,filled:filled,stroked:stroked};
            }
            if(!(kind==="CompoundPathItem"||kind==="GroupItem"&&!item.clipped))throw Error("特殊轮廓使用完整读取");
            var children=snapshot(kind==="GroupItem"?item.pageItems:item.pathItems),results=[];
            samples.push(row.join("|"));
            for(i=0;i<children.length;i++)if(children[i].parent===item)results.push(inspect(children[i],depth+1));
            if(!results.length)throw Error("轮廓组为空");
            samples.push("end");
            return {type:kind,bounds:b,children:results};
        }
        function enter(d){if(app.activeDocument!==d){if(typeof d.activate==="function")d.activate();else app.activeDocument=d;}}
        function collect(layers){
            var list=snapshot(layers);
            for(var i=0;i<list.length;i++){
                var l=list[i];if(!l.visible)continue;
                var a=snapshot(l.pageItems);
                for(var j=0;j<a.length;j++)if(a[j].parent===l&&!a[j].hidden)top.push(a[j]);
                collect(l.layers);
            }
        }
        try{
            enter(scratch);collect(scratch.layers);
            if(!top.length)throw Error("未找到可用轮廓");
            var source=[],i;
            for(i=0;i<top.length;i++)source.push(inspect(top[i],0));
            sourceCheck=true;
            validateProductionContours(source,opts);
            sourceCheck=false;
            var fingerprint=samples.join("\n"),total=points,original=coords;
            stage(opts,"刀线-巡边文档内成组");
            temporary=scratch.layers.add();
            var group=temporary.groupItems.add();group.name="production_contours";
            for(i=0;i<top.length;i++)top[i].duplicate(group,ElementPlacement.PLACEATEND);
            stage(opts,"刀线-原生成组传递");
            var origin=frameOf(group);
            copiedGroup=group.duplicate(layer,ElementPlacement.PLACEATBEGINNING);
            temporary.remove();temporary=null;
            enter(doc);
            stage(opts,"刀线-复核节点和曲线");
            if(!copiedGroup||copiedGroup.parent!==layer||copiedGroup.hidden||copiedGroup.opacity!==100||copiedGroup.clipped)throw Error("刀线组异常");
            copiedGroup.name="production_contours";
            var result=[],a=snapshot(copiedGroup.pageItems);
            var actual=frameOf(copiedGroup);
            if(Math.abs(actual[0]-origin[0])>0.001||Math.abs(actual[1]-origin[1])>0.001){
                copiedGroup.translate(origin[0]-actual[0],origin[1]-actual[1]);
                a=snapshot(copiedGroup.pageItems);
            }
            samples=[];coords=[];points=0;
            for(i=0;i<a.length;i++)if(a[i].parent===copiedGroup)result.push(inspect(a[i],0));
            if(total!==points||fingerprint!==samples.join("\n"))throw Error("刀线层次、样式、节点或坐标变化");
            if(coords.length!==original.length)throw Error("刀线坐标数量变化");
            for(i=0;i<coords.length;i++)if(!(Math.abs(coords[i]-original[i])<=0.01))throw Error("刀线位置或控制柄偏移");
            validateProductionContours(result,opts);
            copied++;copiedPoints+=points;
            return true;
        }catch(e){
            if(temporary){enter(scratch);temporary.remove();}
            if(e.stopBatch)throw e;
            copyReason=e.message;fallback++;
            // 只有源轮廓的尺寸/孔径校验失败是单件问题，不能跳过后续图的整组传递。
            if(sourceCheck)localFallbacks++;
            else disableCopy=true;
            stage(opts,"刀线-恢复完整读取："+e.message);
            return false;
        }
    }
    function validateProductionContours(contours, opts) {
        if (opts.kind !== "keychain" || !opts.merge || !opts.cutlineLongestMm) { return; }
        var body = false, hole = false;
        function visit(data) {
            var stroked = false, b = data.bounds, i;
            if (data.type === "PathItem") {
                stroked = !!data.stroked && !data.filled;
                if (data.closed && data.filled && b && Math.abs((b[2] - b[0]) * 25.4 / 72 - opts.keyholeInnerMm) <= 0.1 && Math.abs((b[1] - b[3]) * 25.4 / 72 - opts.keyholeInnerMm) <= 0.1) { hole = true; }
            } else {
                for (i = 0; i < data.children.length; i++) { if (visit(data.children[i])) { stroked = true; } }
            }
            if (stroked && b && Math.max(b[2] - b[0], b[1] - b[3]) * 25.4 / 72 >= opts.cutlineLongestMm - 0.3) { body = true; }
            return stroked;
        }
        for (var i = 0; i < contours.length; i++) { visit(contours[i]); }
        if (!body) { throw Error("合并后未找到目标尺寸的有效外轮廓"); }
        if (!hole) { throw Error("合并后未找到符合孔径的内孔"); }
    }
    function failureSnapshot(owner, artwork, imageFrame, opts) {
        if (!owner || !opts.failureFolder) { return ""; }
        var live = liveScratch(owner);
        if (!live) { return ""; }
        if (typeof live.activate === "function") { live.activate(); } else { app.activeDocument = live; }
        var layers = snapshot(live.layers);
        for (var i = 0; i < layers.length; i++) { layers[i].locked = false; layers[i].visible = true; }
        var reference = live.layers.add(); reference.name = "诊断参考图片_非成品"; reference.printable = false;
        var copy = artwork.duplicate(reference, ElementPlacement.PLACEATEND);
        synchronizeArtwork(copy, imageFrame || frameOf(artwork));
        try { reference.zOrder(ZOrderMethod.SENDTOBACK); } catch (zError) { }
        var match = /^([A-Za-z]+\d+)/.exec(opts.sourceFile ? new File(opts.sourceFile).name : "");
        var name = "failed_" + (match ? match[1] + "_" : "") + new Date().getTime() + "_" + (++ownerSequence) + ".ai";
        var file = new File(opts.failureFolder.absoluteURI + "/" + name);
        var settings = new IllustratorSaveOptions(); settings.pdfCompatible = true; settings.embedLinkedFiles = true;
        live.saveAs(file, settings);
        if (!file.exists || !file.length) { throw Error("故障现场AI未写入"); }
        return file.fsName;
    }
    function process(doc, artwork, opts) {
        load();
        var directOps = opts.fastVector ? loadVectorOps() : null;
        opts.batchMode = true;
        if (artwork.typename !== "GroupItem") { throw Error("生产对象 artwork 必须是包含单个产品主体的编组"); }
        var scratch = null, scratchOwner = null, outputLayer = null, success = false, cleanupError = null;
        var originalSelection = snapshot(doc.selection || []), activeLayer = doc.activeLayer;
        var originalCoordinates = app.coordinateSystem;
        var error = null, contours = null, cacheTicket = null, cacheHit = false, artworkScale = 1;
        try {
            app.coordinateSystem = CoordinateSystem.DOCUMENTCOORDINATESYSTEM;
            if (opts.cacheContours && opts.sourceFile && opts.kind === "keychain" && mayRepeat(opts.sourceFile)) {
                stage(opts, "核对图片完整内容及刀线参数");
                loadContourCache();
                cacheTicket = contourCache.prepare(opts.cacheSourceFile || opts.sourceFile, contourSignature(doc, artwork, opts));
                contours = contourCache.find(cacheTicket); cacheHit = !!contours;
                if (!cacheHit && cacheTicket && opts.fastVector && opts.reuseCompatibleResults) {
                    contours = contourCache.find({ signature: contourSignature(doc, artwork, opts, false), extension: cacheTicket.extension, content: cacheTicket.content }, false);
                    cacheHit = !!contours;
                }
                if (cacheHit && (!contours.imageBounds || contours.imageBounds.length !== 4)) { contours = null; cacheHit = false; }
                if (cacheHit) { artworkScale = Number(contours.artworkScale) || 1; }
            }
            if (cacheHit) {
                stage(opts, "复用内容及参数完全一致的已验证刀线");
            }
            else {
            var board = doc.artboards[doc.artboards.getActiveArtboardIndex()].artboardRect;
            var bounds = artwork.geometricBounds;
            if (opts.reuseDocuments) { scratchOwner = cachedScratch(doc.documentColorSpace, opts); }
            else {
                cleanup();
                stage(opts, "创建临时巡边文档");
                scratchOwner = ownedScratch(doc.documentColorSpace);
            }
            scratch = scratchOwner.doc;
            stage(opts,"巡边复用-同步画板与栅格参数");
            var previous=scratch.artboards[0].artboardRect;
            if(!previous || previous[0]!==board[0] || previous[1]!==board[1] || previous[2]!==board[2] || previous[3]!==board[3]){
                scratch.artboards[0].artboardRect=[board[0],board[1],board[2],board[3]];
            }else skippedSettings++;
            var rasterKeys=["antiAliasing","clippingMask","colorModel","convertSpotColors","padding","resolution","transparency"];
            var fromSettings=doc.rasterEffectSettings,toSettings=scratch.rasterEffectSettings;
            for(var r=0;r<rasterKeys.length;r++){
                var key=rasterKeys[r],setting=fromSettings[key];
                if(typeof setting==="undefined")continue;
                if(toSettings[key]!==setting)toSettings[key]=setting;
                else skippedSettings++;
            }
            stage(opts, "复制产品主体");
            var copy = artwork.duplicate(scratch.layers[0], ElementPlacement.PLACEATEND);
            app.activeDocument = scratch;
            alignTo(copy, bounds);
            select(scratch, [copy]);
            var fitted = fitTracedProduct(scratch, traceProduct(scratch, copy, opts, directOps), opts, directOps);
            var traced = fitted.traced;
            artworkScale = fitted.scale;
            var imageFrame = frameOf(traced.artwork[0]);
            // 原始图案仍留在排版文档；合并文档中只保留生产线，防止误选图案黑线。
            for (var i = 0; i < traced.artwork.length; i++) { traced.artwork[i].remove(); }
            scratch.activeLayer = traced.layer;
            // 批量开孔直接使用已传入的路径，合并前统一选中刀线和孔。
            var explicitHole=opts.fastVector && opts.merge && opts.kind==="keychain" && app.activeDocument===scratch;
            if(explicitHole)scratch.selection=null;
            else select(scratch,traced.cutlines);
            var added, mergeStatus = { text: "" };
            if (opts.kind === "keychain") {
                stage(opts, "添加钥匙孔");
                added = workflow.keyhole({ deferSelection:explicitHole, keyholeOuterMm: opts.keyholeOuterMm, keyholeInnerMm: opts.keyholeInnerMm,
                    batchMode: true, document: scratch, sourceItems: traced.cutlines }, { text: "" });
                if (opts.merge) {
                    stage(opts, "准备合并钥匙孔轮廓");
                    select(scratch, traced.cutlines.concat(added));
                    merge.keyhole({ offsetMm: opts.offsetMm, batchStrict: true, vectorOps: directOps, onStage: opts.onStage,
                        batchMode: true, document: scratch, sourceItems: traced.cutlines.concat(added) }, mergeStatus);
                }
            } else if (opts.kind === "stand") {
                added = workflow.stand({ templateName: opts.templateName, overlapMm: opts.overlapMm,
                    batchMode: true, document: scratch, sourceItems: traced.cutlines }, { text: "" });
                if (opts.merge) {
                    select(scratch, added);
                    merge.stand({ batchStrict: true, vectorOps: directOps, onStage: opts.onStage,
                        batchMode: true, document: scratch, sourceItems: added }, mergeStatus);
                }
            } else { throw Error("未知生产类型：" + opts.kind); }
            stage(opts, "刷新最终刀线对象");
            if (typeof scratch.activate === "function") { scratch.activate(); } else { app.activeDocument = scratch; }
            app.redraw();
            scratch.selection = null;
            if(enabled && opts.kind==="keychain" && opts.merge && opts.cutlineLongestMm && !cacheTicket && !disableCopy){
                stage(opts,"刀线-采样读取");
                var fastOK=false;
                try{
                    outputLayer=doc.layers.add();outputLayer.name="自动生产轮廓_"+opts.kind;
                }catch(layerError){
                    disableCopy=true;fallback++;copyReason=layerError.message;
                }
                if(!disableCopy)fastOK=sampledTransfer(scratch,doc,outputLayer,opts);
                if(fastOK){
                    contours={imageBounds:imageFrame};
                }else{
                    if(outputLayer){app.activeDocument=doc;outputLayer.remove();outputLayer=null;}
                    app.activeDocument=scratch;
                }
            }
            if(!outputLayer){
                stage(opts,"读取最终刀线路径数据");
                contours=readContours(scratch);
                contours.artworkScale=artworkScale;
                contours.imageBounds=imageFrame;
            }
            }
            if(!outputLayer){
                stage(opts,"核对合并后外轮廓与内孔完整性");
                validateProductionContours(contours,opts);
                stage(opts,"激活排版文档");
                if(typeof doc.activate==="function")doc.activate();else app.activeDocument=doc;
                stage(opts,"创建生产刀线图层");
                outputLayer=doc.layers.add();outputLayer.name="自动生产轮廓_"+opts.kind;
                var group=outputLayer.groupItems.add();group.name="production_contours";
                stage(opts,"写入生产刀线路径数据");
                var contourChecks=[];
                for(i=contours.length-1;i>=0;i--)writeContour(group,contours[i],contourChecks);
                stage(opts,"校验刀线传递尺寸");
                checkContours(contourChecks);
            }
            stage(opts, "将图片锁定到巡边参照框并核对位置尺寸");
            synchronizeArtwork(artwork, contours.imageBounds);
            if (!cacheHit && cacheTicket) { contourCache.remember(cacheTicket, contours); }
            stage(opts, cacheHit ? "已完成相同图片刀线复用" : opts.reuseDocuments ? "保留巡边工作文档供下一项复用" : "关闭临时巡边文档");
            success = true;
            if (cacheHit) { successfulCacheHits++; }
        } catch (e) {
            error = e;
            var willRetry = opts.deferDiagnostics && opts.fastVector && /偏移展开后选区丢失|矢量运算没有选中对象|偏移效果没有按预期|偏移结果没有有效轮廓|合并后未找到|Drop Shadow.*未找到黑色底/.test(e.message || "");
            if (!e.stopBatch && !willRetry && scratchOwner && opts.failureFolder) {
                try {
                    var diagnostic = failureSnapshot(scratchOwner, artwork, typeof imageFrame !== "undefined" ? imageFrame : null, opts);
                    if (diagnostic) { error.message += "；诊断AI：" + diagnostic; }
                } catch (diagnosticError) { error.message += "；诊断AI未保存：" + diagnosticError.message; }
            }
        }
        finally {
            if (scratch && (!opts.reuseDocuments || !success)) {
                try {
                    closeScratch(scratchOwner);
                    if (scratchCache && scratchCache.owner === scratchOwner) { scratchCache = null; }
                } catch (closeError) { cleanupError = closeError; }
            } else if (!success && scratchCache) {
                try { cleanup(); } catch (resetError) { cleanupError = resetError; }
            }
            try {
                app.activeDocument = doc;
                if ((!success || cleanupError) && outputLayer) { outputLayer.remove(); }
                doc.activeLayer = activeLayer;
                select(doc, originalSelection);
            } catch (restoreError) {
                if (!cleanupError) { cleanupError = restoreError; }
                else { cleanupError.message += "；恢复排版文档失败：" + restoreError.message; }
            } finally { app.coordinateSystem = originalCoordinates; }
        }
        if (cleanupError) {
            var originalDetail = error ? "原始处理错误：" + error.message + (error.fileName ? "；原脚本：" + error.fileName : "") + (typeof error.line !== "undefined" ? "；原行号：" + error.line : "") + "\n" : "";
            var fatal = Error(originalDetail + "临时生产文档清理/恢复失败，已停止本次批处理：" + cleanupError.message);
            fatal.stopBatch = true;
            throw fatal;
        }
        if (error) { throw error; }
    }
    $.global.__ACRYLIC_PRODUCTION_API__ = {
        process: process, indexSizes:indexSizes, enable:function(){enabled=true;},
        cleanup: function () { try { cleanup(); } finally { if (contourCache) { contourCache.clear(); } } },
        stats: function () {
            var value = contourCache ? contourCache.stats() : { hits: 0, misses: 0, skipped: 0 };
            value.localFallbacks=localFallbacks;value.transferDisabled=disableCopy;value.recycle=recycle;value.hits = successfulCacheHits; value.copied=copied;value.copiedPoints=copiedPoints;value.fallback=fallback;value.uniqueSkips=uniqueSkips;value.copyReason=copyReason;value.lightReset=lightReset;value.skippedSettings=skippedSettings;return value;
        }
    };
}());
