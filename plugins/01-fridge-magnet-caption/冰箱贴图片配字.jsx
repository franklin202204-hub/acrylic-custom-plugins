#target illustrator
/* 冰箱贴图片配字 v2.0（基于 v1.0 + 原版图片批量配字 v1.8 的 Excel 读取器调整）
   用途：选择「处理好的图片文件夹」+「该批次的定制内容 Excel（.xlsx）」→ 按定制SKU 匹配；
        字体/颜色按 Excel 每单；文字先按统一视觉字高起步，超过图片宽度90%才缩字号；
        文字在图片下方居中，间距默认 1.0mm；每单独立群组，最长边默认 8cm；
        平铺成品之间横竖间距默认 2cm，每行 12 个；自动保存 AI + 报告 + 预览图。
   运行：AI 菜单 文件 → 脚本 → 其他脚本 → 选择本文件。
*/
(function () {
    var SCRIPT_TITLE = "冰箱贴图片配字 v2.0";
    var DEFAULT_WORK = "";
    var DEFAULTS = { longestCM: 8, textHeightMM: 5.4, textWidthPct: 90, gapMM: 1.0, spacingCM: 2.0, colsPerRow: 12, marginMM: 10, fallbackFont: "MicrosoftYaHei", placeholderText: "待补充文字" };
    var FONT_PS_MAP = {
        "ComicRelief": "ComicRelief-Regular",
        "DynaPuff": "DynaPuff-Regular",
        "Faustina Italic": "Faustina-Italic",
        "HennyPenny": "HennyPenny-Regular",
        "KaushanScript": "KaushanScript-Regular",
        "MeowScript": "MeowScript-Regular",
        "NewRocker": "NewRocker-Regular",
        "Onetime Script_0": "OnetimeScript",
        "Shojumaru": "Shojumaru-Regular",
        "StoryScript": "StoryScript-Regular",
        "TradeWinds": "TradeWinds",
        "Updock": "UpDock",
        "Yesteryear": "Yesteryear-Regular"
    };
    var mm = 72 / 25.4;
    var fontLookup = null;

    function trim(s) { return String(s === null || s === undefined ? "" : s).replace(/^\s+|\s+$/g, ""); }
function baseNameOf(p) { var s = String(p === null || p === undefined ? "" : p).replace(/\\/g, "/"); var i = s.lastIndexOf("/"); return i >= 0 ? s.substring(i + 1) : s; }
    function pad2(n) { return n < 10 ? "0" + n : "" + n; }
    function stamp() { var d = new Date(); return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "-" + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()); }
    function parseHex(hex) {
        var m = /^#?([0-9A-Fa-f]{6})$/.exec(trim(hex));
        if (!m) { return [0, 0, 0]; }
        return [parseInt(m[1].substr(0, 2), 16), parseInt(m[1].substr(2, 2), 16), parseInt(m[1].substr(4, 2), 16)];
    }
    function jsonQuote(s) {
        return '"' + String(s).replace(/[\\"\x00-\x1f\u2028\u2029]/g, function (c) {
            if (c === '"') { return '\\"'; } if (c === '\\') { return '\\\\'; }
            var h = c.charCodeAt(0).toString(16); return '\\u' + ('0000' + h).slice(-4);
        }) + '"';
    }
    function jsonStr(v) {
        var t = typeof v, out = [], i, k;
        if (v === null || t === 'undefined') { return 'null'; }
        if (t === 'string') { return jsonQuote(v); }
        if (t === 'number') { return isFinite(v) ? String(v) : 'null'; }
        if (t === 'boolean') { return v ? 'true' : 'false'; }
        if (v instanceof Array) { for (i = 0; i < v.length; i++) { out.push(jsonStr(v[i])); } return '[' + out.join(',') + ']'; }
        for (k in v) { if (v.hasOwnProperty(k)) { out.push(jsonQuote(k) + ':' + jsonStr(v[k])); } }
        return '{' + out.join(',') + '}';
    }

var CaptionNativeScript="$ErrorActionPreference = 'Stop'\u000a$base = $PSScriptRoot\u000a$zip = $null\u000a$utf8 = New-Object System.Text.UTF8Encoding($false)\u000afunction Load-XmlEntry($entry) {\u000a    if ($null -eq $entry) { throw 'XLSX entry is missing.' }\u000a    if ($entry.Length -gt 150MB) { throw 'XML entry exceeds 150MB. Simplify this workbook.' }\u000a    $settings = New-Object System.Xml.XmlReaderSettings\u000a    $settings.DtdProcessing = [System.Xml.DtdProcessing]::Prohibit\u000a    $settings.XmlResolver = $null\u000a    $stream = $entry.Open()\u000a    $reader = [System.Xml.XmlReader]::Create($stream, $settings)\u000a    try {\u000a        $doc = New-Object System.Xml.XmlDocument\u000a        $doc.XmlResolver = $null\u000a        $doc.Load($reader)\u000a        return ,$doc\u000a    } finally { $reader.Dispose(); $stream.Dispose() }\u000a}\u000afunction Join-Text($node) {\u000a    $builder = New-Object System.Text.StringBuilder\u000a    foreach ($t in $node.SelectNodes(\".//*[local-name()='t' and not(ancestor::*[local-name()='rPh'])]\")) { [void]$builder.Append($t.InnerText) }\u000a    return $builder.ToString()\u000a}\u000atry {\u000a    $request = [System.IO.File]::ReadAllText((Join-Path $base 'input.json'), [System.Text.Encoding]::UTF8) | ConvertFrom-Json\u000a    Add-Type -AssemblyName System.IO.Compression.FileSystem\u000a    $zip = [System.IO.Compression.ZipFile]::OpenRead([string]$request.path)\u000a    $workbook = Load-XmlEntry ($zip.GetEntry('xl/workbook.xml'))\u000a    $sheets = @($workbook.SelectNodes(\"//*[local-name()='sheets']/*[local-name()='sheet']\"))\u000a    $names = @($sheets | ForEach-Object { $_.GetAttribute('name') })\u000a    if ($request.op -eq 'list') {\u000a        $result = @{ ok = $true; names = $names }\u000a    } else {\u000a        $selected = @($sheets | Where-Object { $_.GetAttribute('name') -ceq [string]$request.sheet })\u000a        if ($selected.Count -ne 1) { throw 'Selected worksheet was not found.' }\u000a        $relationshipId = $selected[0].GetAttribute('id', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships')\u000a        if (!$relationshipId) { $relationshipId = $selected[0].GetAttribute('id', 'http://purl.oclc.org/ooxml/officeDocument/relationships') }\u000a        $rels = Load-XmlEntry ($zip.GetEntry('xl/_rels/workbook.xml.rels'))\u000a        $rel = @($rels.DocumentElement.ChildNodes | Where-Object { $_.GetAttribute('Id') -ceq $relationshipId })\u000a        if ($rel.Count -ne 1 -or $rel[0].GetAttribute('TargetMode') -eq 'External') { throw 'Invalid worksheet relationship.' }\u000a        $target = [System.Uri]::UnescapeDataString($rel[0].GetAttribute('Target'))\u000a        if (!$target.StartsWith('/')) { $target = 'xl/' + $target }\u000a        $parts = New-Object 'System.Collections.Generic.List[string]'\u000a        foreach ($part in $target.Split('/')) {\u000a            if ($part -eq '..') { if ($parts.Count -eq 0) { throw 'Invalid worksheet path.' }; $parts.RemoveAt($parts.Count - 1) }\u000a            elseif ($part -ne '' -and $part -ne '.') { $parts.Add($part) }\u000a        }\u000a        $sheetXml = Load-XmlEntry ($zip.GetEntry(($parts -join '/')))\u000a        $shared = New-Object 'System.Collections.Generic.List[string]'\u000a        $sharedEntry = $zip.GetEntry('xl/sharedStrings.xml')\u000a        if ($null -ne $sharedEntry) {\u000a            $strings = Load-XmlEntry $sharedEntry\u000a            foreach ($si in $strings.DocumentElement.ChildNodes) {\u000a                if ($si.LocalName -eq 'si') { $shared.Add((Join-Text $si)) }\u000a                if ($shared.Count -gt 500000) { throw 'Too many shared strings. Simplify this workbook.' }\u000a            }\u000a        }\u000a        $cells = New-Object 'System.Collections.Generic.List[object]'\u000a        foreach ($cell in $sheetXml.SelectNodes(\"/*[local-name()='worksheet']/*[local-name()='sheetData']/*[local-name()='row']/*[local-name()='c']\")) {\u000a            $type = $cell.GetAttribute('t')\u000a            $valueNode = $cell.SelectSingleNode(\"./*[local-name()='v']\")\u000a            if ($type -eq 'inlineStr') { $value = Join-Text $cell }\u000a            elseif ($null -eq $valueNode) { continue }\u000a            else {\u000a                $raw = $valueNode.InnerText\u000a                if ($raw -eq '') { continue }\u000a                if ($type -eq 's') {\u000a                    $idx = [int]$raw\u000a                    if ($idx -lt 0 -or $idx -ge $shared.Count) { throw 'Invalid shared string index.' }\u000a                    $value = $shared[$idx]\u000a                } elseif ($type -eq '' -or $type -eq 'n') {\u000a                    $value = [double]::Parse($raw, [System.Globalization.CultureInfo]::InvariantCulture)\u000a                } else { $value = $raw }\u000a            }\u000a            if ($null -eq $value -or [string]$value -eq '') { continue }\u000a            $address = $cell.GetAttribute('r')\u000a            if ($address -notmatch '^([A-Za-z]+)([0-9]+)$') { throw 'Invalid cell address.' }\u000a            $column = 0\u000a            foreach ($letter in $Matches[1].ToUpperInvariant().ToCharArray()) { $column = $column * 26 + ([int]$letter - 64) }\u000a            $row = [int]$Matches[2] - 1; $column--\u000a            if ($row -gt 99999 -or $column -gt 255) { throw 'Data exceeds 100000 rows or 256 columns. Copy the ID and text columns to a smaller workbook.' }\u000a            $cells.Add([object]@($row, $column, $value))\u000a            if ($cells.Count -gt 200000) { throw 'More than 200000 non-empty cells. Copy the ID and text columns to a smaller workbook.' }\u000a        }\u000a        $result = @{ ok = $true; cells = $cells.ToArray() }\u000a    }\u000a} catch {\u000a    $result = @{ ok = $false; error = $_.Exception.Message }\u000a} finally {\u000a    if ($null -ne $zip) { $zip.Dispose() }\u000a}\u000a[System.IO.File]::WriteAllText((Join-Path $base 'result.json'), ($result | ConvertTo-Json -Depth 8 -Compress), $utf8)\u000a";
function CaptionReaderFactory(core, script) {
    function write(file, value) {
        file.encoding = "UTF-8";
        if (!file.open("w")) { throw new Error("无法创建临时读取文件：" + file.error); }
        try { if (!file.write("\uFEFF" + value)) { throw new Error("临时文件写入失败。"); } } finally { file.close(); }
    }
    function read(request, tick) {
        if (!/windows/i.test($.os)) { throw new Error("此修正版面向 Windows Illustrator。"); }
        var dir = new Folder(Folder.temp.fsName + "/AIImageCaption_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000000));
        if (!dir.create()) { throw new Error("无法创建临时文件夹。"); }
        var input = new File(dir.fsName + "/input.json"), ps = new File(dir.fsName + "/read.ps1"), cmd = new File(dir.fsName + "/read.cmd"), result = new File(dir.fsName + "/result.json"), done = new File(dir.fsName + "/done");
        var finished = false, succeeded = false;
        try {
            write(input,core.stringify(request)); write(ps,script);
            // No user-controlled path is interpolated into a command. The XLSX path lives in input.json.
            cmd.encoding = "BINARY";
            if (!cmd.open("w")) { throw new Error("无法创建读取启动文件。"); }
            try { cmd.write('@echo off\r\npowershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0read.ps1" > "%~dp0process.log" 2>&1\r\ntype nul > "%~dp0done"\r\n'); } finally { cmd.close(); }
            if (!cmd.execute()) { throw new Error("Windows 未能启动表格读取。请检查系统是否允许运行 PowerShell。"); }
            var start = new Date().getTime();
            while (!done.exists) {
                if (tick && tick(new Date().getTime() - start) === false) { throw new Error("已取消读取。"); }
                if (new Date().getTime() - start > 45000) { throw new Error("读取超过 45 秒。请将 ID 和文字两列复制到新的 XLSX 后重试。诊断目录：" + dir.fsName); }
                $.sleep(100);
            }
            finished = true;
            if (!result.exists) { throw new Error("Windows 表格读取未完成，请检查 PowerShell 是否被系统拦截。诊断目录：" + dir.fsName); }
            result.encoding = "UTF-8";
            if (!result.open("r")) { throw new Error("无法读取表格结果。"); }
            var json; try { json = result.read().replace(/^\uFEFF/,""); } finally { result.close(); }
            var data = eval("(" + json.replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029") + ")");
            if (!data.ok) { throw new Error("表格读取失败：" + data.error); }
            succeeded = true;
            return data;
        } catch(e) {
            var detail = String(e.message || e), log = new File(dir.fsName + "/process.log");
            if(log.exists){try{log.encoding="UTF-8";if(log.open("r")){var content=log.read();log.close();if(content){detail+="\n系统提示："+content.slice(-1500);}}}catch(ignored){}}
            var failure = new Error(detail + "\n诊断目录：" + dir.fsName);throw failure;
        } finally {
            // On cancellation / timeout leave running worker files intact; its diagnostic path is retained.
            if (succeeded && finished && result.exists) {
                var files = dir.getFiles(); for (var i = 0; i < files.length; i++) { if (files[i] instanceof File) { try { files[i].remove(); } catch (ignore) {} } }
                try { dir.remove(); } catch (ignore2) {}
            }
        }
    }
    function toRows(cells) {
        var rows = [], i, cell;
        for (i = 0; i < cells.length; i++) { cell = cells[i]; if (!rows[cell[0]]) { rows[cell[0]] = []; } rows[cell[0]][cell[1]] = cell[2]; }
        return rows;
    }
    return {read:read,toRows:toRows};
}

    // ---------------- Excel 解析 ----------------
    function cellText(v) {
        if (v === null || v === undefined) { return ""; }
        if (typeof v === "number") { return String(v); }
        return trim(v);
    }

    // ---------------- 快速读取 XLSX（Windows tar 解压 + 直接解析 XML，避免每次预览卡 2–4 秒） ----------------
    function xmlDecode(s) {
        return String(s).replace(/&#x([0-9A-Fa-f]+);/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
            .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(parseInt(d, 10)); })
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
    }
    function xmlAttr(tag, name) {
        var s = String(tag || ""), i = 0, n = String(name);
        while ((i = s.indexOf(n, i)) >= 0) {
            var before = i > 0 ? s.charAt(i - 1) : " ";
            if (before !== " " && before !== "\t" && before !== "\r" && before !== "\n") { i += n.length; continue; }
            var j = i + n.length, ch;
            while (j < s.length) { ch = s.charAt(j); if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") { j++; } else { break; } }
            if (s.charAt(j) !== "=") { i += n.length; continue; }
            j++;
            while (j < s.length) { ch = s.charAt(j); if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") { j++; } else { break; } }
            var q = s.charAt(j);
            if (q !== '"' && q !== "'") { i += n.length; continue; }
            var end = s.indexOf(q, j + 1);
            if (end < 0) { return ""; }
            return xmlDecode(s.substring(j + 1, end));
        }
        return "";
    }
    function xmlTText(fragment) {
        var out = "", m, re = /<t\b[^>]*>([\s\S]*?)<\/t>/g, s = String(fragment || "");
        while ((m = re.exec(s)) !== null) { out += m[1]; }
        return xmlDecode(out);
    }
    function readUtf8Text(path) {
        var f = new File(path); f.encoding = "UTF-8";
        if (!f.open("r")) { return ""; }
        try { return f.read(); } finally { f.close(); }
    }
    function removeDirQuiet(dir) {
        try {
            var list = dir.getFiles();
            if (list) {
                for (var i = 0; i < list.length; i++) {
                    try { if (list[i] instanceof Folder) { removeDirQuiet(list[i]); } else { list[i].remove(); } } catch (ignRm) { }
                }
            }
            dir.remove();
        } catch (ignRmDir) { }
    }
    function fastReadXlsx(file) {
        if (!/windows/i.test($.os)) { return null; }
        var tarExe = new File("C:/Windows/System32/tar.exe");
        if (!tarExe.exists) { return null; }
        var dir = new Folder(Folder.temp.fsName + "/FridgeXlsx_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000000));
        if (!dir.create()) { return null; }
        var succeeded = false;
        try {
            var src = new File(dir.fsName + "/input.xlsx");
            if (!file.copy(src)) { return null; }
            var outDir = new Folder(dir.fsName + "/x");
            if (!outDir.create()) { return null; }
            var done = new File(dir.fsName + "/done"), cmd = new File(dir.fsName + "/unzip.cmd");
            cmd.encoding = "ASCII";
            if (!cmd.open("w")) { return null; }
            cmd.write("@echo off\r\ncd /d \"%~dp0\"\r\n\"%SystemRoot%\\System32\\tar.exe\" -xf \"input.xlsx\" -C \"x\" > \"tar.log\" 2>&1\r\nif errorlevel 1 exit /b 1\r\ntype nul > \"done\"\r\n");
            cmd.close();
            try { if (!cmd.execute()) { return null; } } catch (ignExec) { return null; }
            var started = new Date().getTime();
            while (!done.exists) {
                if (new Date().getTime() - started > 6000) { return null; }
                $.sleep(25);
            }
            var wb = readUtf8Text(dir.fsName + "/x/xl/workbook.xml");
            var sheets = wb.match(/<sheet\b[^>]*>/g) || [];
            if (!sheets.length) { return null; }
            var chosen = null, chosenName = "", i, tag, nm, rid;
            for (i = 0; i < sheets.length; i++) {
                tag = sheets[i]; nm = xmlAttr(tag, "name");
                if (i === 0) { chosen = tag; chosenName = nm; }
                if (/sheet/i.test(nm)) { chosen = tag; chosenName = nm; break; }
            }
            var ridMatch = /\br:id\s*=\s*"([^"]*)"/.exec(chosen);
            rid = ridMatch ? ridMatch[1] : "";
            var target = "";
            if (rid) {
                var rels = readUtf8Text(dir.fsName + "/x/xl/_rels/workbook.xml.rels");
                var relTags = rels.match(/<Relationship\b[^>]*>/g) || [];
                for (i = 0; i < relTags.length; i++) {
                    if (xmlAttr(relTags[i], "Id") === rid) { target = xmlAttr(relTags[i], "Target"); break; }
                }
            }
            if (!target) { target = "worksheets/sheet1.xml"; }
            target = target.replace(/\\/g, "/").replace(/^\/+/, "");
            if (target.indexOf("xl/") !== 0) { target = "xl/" + target; }
            var sheetXml = readUtf8Text(dir.fsName + "/x/" + target);
            if (!sheetXml) { return null; }
            var shared = [];
            var sharedXml = readUtf8Text(dir.fsName + "/x/xl/sharedStrings.xml");
            if (sharedXml) {
                var mSi, reSi = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
                while ((mSi = reSi.exec(sharedXml)) !== null) {
                    var si = mSi[1].replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, "");
                    shared.push(xmlTText(si));
                    if (shared.length > 500000) { return null; }
                }
            }
            var cells = [], mC, tagRe = /<c\b([^>]*?)(\/?)>/g, count = 0;
            while ((mC = tagRe.exec(sheetXml)) !== null) {
                var attrs = mC[1] || "";
                if (attrs === undefined) { attrs = ""; }
                var selfClose = (mC[2] === "/");
                // ExtendScript 的 exec 对带可选分支的复杂正则有捕获组异常，这里改用起始标签 + indexOf 找闭合标签
                var body = "";
                if (attrs.indexOf(">") === -1) {
                    // 正常捕获到了属性；如果属性捕获为空，则从整个匹配中截出 <c 与 > 之间的内容兜底
                    if (!attrs) { var mt = /<c\b([^>]*)>/.exec(mC[0]); if (mt) { attrs = mt[1] || ""; if (/\/$/.test(attrs)) { selfClose = true; attrs = attrs.replace(/\/$/, ""); } } }
                }
                if (!selfClose) {
                    var closeIdx = sheetXml.indexOf("</c>", tagRe.lastIndex);
                    if (closeIdx < 0) { continue; }
                    body = sheetXml.substring(tagRe.lastIndex, closeIdx);
                    tagRe.lastIndex = closeIdx + 4;
                }
                var ref = xmlAttr(attrs, "r"), typ = xmlAttr(attrs, "t");
                if (!ref) { continue; }
                var am = /^([A-Za-z]+)([0-9]+)$/.exec(ref);
                if (!am) { continue; }
                var val, has = false;
                if (typ === "inlineStr") { val = xmlTText(body); has = true; }
                else {
                    var vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
                    if (!vm) { continue; }
                    var raw = vm[1];
                    if (raw === "") { continue; }
                    if (typ === "s") {
                        var idx = parseInt(raw, 10);
                        if (!(idx >= 0 && idx < shared.length)) { continue; }
                        val = shared[idx]; has = true;
                    } else if (typ === "str" || typ === "e") { val = xmlDecode(raw); has = true; }
                    else if (typ === "b") { val = (raw === "1") ? 1 : 0; has = true; }
                    else { val = Number(raw); if (!isFinite(val)) { val = xmlDecode(raw); } has = true; }
                }
                if (!has || val === null || val === undefined || String(val) === "") { continue; }
                var col = 0, letters = am[1].toUpperCase();
                for (var li = 0; li < letters.length; li++) { col = col * 26 + (letters.charCodeAt(li) - 64); }
                var row = parseInt(am[2], 10) - 1;
                if (row > 99999 || col - 1 > 255) { return null; }
                cells.push([row, col - 1, val]);
                if (++count > 200000) { return null; }
            }
            succeeded = true;
            return { sheet: chosenName, cells: cells };
        } catch (eFast) {
            return null;
        } finally {
            removeDirQuiet(dir);
        }
    }

    function loadOrdersFromXlsx(xlsxPath) {
        var f = new File(xlsxPath);
        if (!f.exists) { throw new Error("找不到 Excel 文件：" + xlsxPath); }
        if (!/\.xlsx$/i.test(f.name)) { throw new Error("只支持 .xlsx 格式的定制内容 Excel：" + f.name); }
        var sheetName = "", cells = [];
        var fast = null;
        try { fast = fastReadXlsx(f); } catch (ignFast) { fast = null; }
        if (fast) {
            sheetName = fast.sheet || ""; cells = fast.cells || [];
        } else {
            var core = { stringify: jsonStr };
            var reader = CaptionReaderFactory(core, CaptionNativeScript);
            var tick = function () { return true; };
            var listed = reader.read({ op: "list", path: f.fsName }, tick);
            var names = listed.names || [];
            if (!names.length) { throw new Error("Excel 里没有工作表：" + f.name); }
            sheetName = names[0];
            for (var ni = 0; ni < names.length; ni++) { if (/sheet/i.test(names[ni])) { sheetName = names[ni]; break; } }
            var data = reader.read({ op: "read", path: f.fsName, sheet: sheetName }, tick);
            cells = data.cells || [];
        }
        var rows = [], i, cell;
        for (i = 0; i < cells.length; i++) {
            cell = cells[i];
            if (!rows[cell[0]]) { rows[cell[0]] = []; }
            rows[cell[0]][cell[1]] = cell[2];
        }
        // 找表头
        var headerRow = -1, idCol = -1, textCol = -1, colorCol = -1, fontCol = -1, regionCol = -1;
        var r, c, row, val, maxScan = Math.min(rows.length, 30);
        for (r = 0; r < maxScan; r++) {
            row = rows[r] || [];
            for (c = 0; c < row.length; c++) {
                val = cellText(row[c]);
                if (val === "定制SKU") { idCol = c; }
                else if (val === "文字内容") { textCol = c; }
                else if (val === "文字颜色") { colorCol = c; }
                else if (val === "字体") { fontCol = c; }
                else if (val === "定制区域") { regionCol = c; }
            }
            if (idCol >= 0 && textCol >= 0 && colorCol >= 0 && fontCol >= 0) { headerRow = r; break; }
        }
        if (headerRow < 0) { throw new Error("Excel 表头里没找到「定制SKU、文字内容、文字颜色、字体」列，请确认选的是定制内容原表。"); }
        if (regionCol < 0) { regionCol = idCol >= 1 ? idCol - 1 : -1; }

        var orders = [], map = {}, cur = null, sku, region, tval, cval, fval;
        for (r = headerRow + 1; r < rows.length; r++) {
            row = rows[r] || [];
            sku = cellText(row[idCol]).replace(/^'/, "");
            region = regionCol >= 0 ? cellText(row[regionCol]) : "";
            tval = cellText(row[textCol]);
            cval = cellText(row[colorCol]);
            fval = cellText(row[fontCol]);
            if (sku) {
                if (!/^\d+$/.test(sku)) { throw new Error("Excel 第 " + (r + 1) + " 行定制SKU不是纯数字：" + sku); }
                if (map["$" + sku]) { throw new Error("Excel 里定制SKU重复：" + sku); }
                cur = { sku: sku, text: "", textRaw: tval, colorHex: cval || "#000000", fontName: fval, hasRegion2: false };
                orders.push(cur); map["$" + sku] = cur;
            }
            if (!cur) { continue; }
            if (region === "定制区域二" || (!region && tval && tval !== "\\" && !cur.hasRegion2 && cur.textRaw === "\\")) {
                cur.text = tval.replace(/[\t\r\n]+/g, " ");
                cur.colorHex = cval || "#000000";
                cur.fontName = fval;
                cur.hasRegion2 = true;
            }
        }
        // 没遇到区域二时兜底用同一行的文字（但忽略区域一的 "\" 占位）
        var order;
        for (i = 0; i < orders.length; i++) {
            order = orders[i];
            if (!order.hasRegion2) {
                if (order.textRaw && order.textRaw !== "\\") { order.text = order.textRaw; }
                order.hasRegion2 = true;
            }
            if (!order.fontName) { throw new Error("定制SKU " + order.sku + " 的字体为空，请检查 Excel。"); }
            if (!trim(order.text)) { order.text = DEFAULTS.placeholderText; order.textDefaulted = true; }
            if (!/^#?[0-9A-Fa-f]{6}$/.test(trim(order.colorHex))) { throw new Error("定制SKU " + order.sku + " 的文字颜色不是 #RRGGBB：" + order.colorHex); }
            if (order.colorHex.charAt(0) !== "#") { order.colorHex = "#" + order.colorHex; }
            order.color = parseHex(order.colorHex);
            order.fontPS = resolveFontPs(order.fontName);
        }
        if (!orders.length) { throw new Error("Excel 里没有解析到订单行。"); }
        return { orders: orders, map: map, path: f.fsName, sheet: sheetName };
    }

    function normFont(s) { return String(s).toLowerCase().replace(/[\s_\-]+/g, ""); }
    function buildFontLookup() {
        fontLookup = {};
        var all = app.textFonts, i, f, fam, key;
        for (i = 0; i < all.length; i++) {
            f = all[i];
            fontLookup[normFont(f.name)] = f.name;
            try { fam = f.family; if (fam) { key = normFont(fam); if (!fontLookup[key]) { fontLookup[key] = f.name; } } } catch (ign) {}
        }
    }
    function resolveFontPs(fontName) {
        var name = trim(fontName);
        if (FONT_PS_MAP[name]) { return FONT_PS_MAP[name]; }
        if (!fontLookup) { buildFontLookup(); }
        var k = normFont(name);
        if (fontLookup[k]) { return fontLookup[k]; }
        // 去掉 _数字 后缀再找（如 Onetime Script_0）
        var k2 = normFont(name.replace(/_\d+$/, ""));
        if (fontLookup[k2]) { return fontLookup[k2]; }
        return name; // 最后交给 getByName 报错
    }
    function getFontByName(ps) {
        try { return app.textFonts.getByName(ps); } catch (e) { throw new Error("字体未安装或名称不符：" + ps + "（请先安装字体并重启 Illustrator）"); }
    }

    // ---------------- 图片扫描与匹配 ----------------
    function matchSku(fileName, map) {
        var stem = String(fileName).replace(/\.[^.]+$/, "");
        var parts = stem.match(/\d+/g) || [];
        var found = [], seen = {}, i, p;
        for (i = 0; i < parts.length; i++) {
            p = parts[i];
            if (map["$" + p] && !seen["$" + p]) { found.push(p); seen["$" + p] = true; }
        }
        if (found.length === 1) { return { status: "matched", sku: found[0], data: map["$" + found[0]] }; }
        if (!found.length) { return { status: "unmatched", reason: "文件名里没有匹配到 Excel 中的定制SKU" }; }
        return { status: "ambiguous", reason: "文件名同时匹配多个SKU：" + found.join("、") };
    }
    function naturalCompare(a, b) {
        var x = String(a).toLowerCase().match(/\d+|\D+/g) || [], y = String(b).toLowerCase().match(/\d+|\D+/g) || [], n = Math.min(x.length, y.length), k;
        for (k = 0; k < n; k++) {
            if (x[k] === y[k]) { continue; }
            if (/^\d+$/.test(x[k]) && /^\d+$/.test(y[k])) {
                var xx = x[k].replace(/^0+/, "") || "0", yy = y[k].replace(/^0+/, "") || "0";
                if (xx.length !== yy.length) { return xx.length - yy.length; }
                if (xx !== yy) { return xx < yy ? -1 : 1; }
            } else { return x[k] < y[k] ? -1 : 1; }
        }
        return x.length - y.length;
    }
    function scanImages(folderPath) {
        var folder = new Folder(folderPath);
        if (!folder.exists) { throw new Error("图片文件夹不存在：" + folderPath); }
        var items = folder.getFiles(), files = [], i, f, name;
        if (!items) { throw new Error("无法读取文件夹：" + folderPath); }
        for (i = 0; i < items.length; i++) {
            f = items[i];
            if (f instanceof Folder) { continue; }
            name = File.decode(f.name);
            if (/\.(png|jpe?g|tiff?|psd|bmp)$/i.test(name)) { files.push({ path: f.fsName, name: name }); }
        }
        files.sort(function (a, b) { return naturalCompare(a.name, b.name); });
        return files;
    }

    function buildPlan(folderPath, xlsxPath) {
        var data = loadOrdersFromXlsx(xlsxPath);
        var files = scanImages(folderPath), items = [], countBySku = {}, i, m, order;
        for (i = 0; i < files.length; i++) {
            m = matchSku(files[i].name, data.map);
            if (m.status === "matched") { countBySku["$" + m.sku] = (countBySku["$" + m.sku] || 0) + 1; }
            items.push({ file: files[i], match: m });
        }
        // 按图片数量做成品：每张能匹配到 SKU 的图片都单独做一个成品，副本/同SKU重复图不再忽略
        var matched = 0, skipped = 0;
        for (i = 0; i < items.length; i++) {
            m = items[i].match;
            if (m.status === "matched") {
                items[i].status = "matched"; matched++;
            } else {
                items[i].status = m.status; items[i].reason = m.reason; skipped++;
            }
        }
        // Excel 里有但没找到图的订单
        var missingImages = [];
        for (i = 0; i < data.orders.length; i++) {
            order = data.orders[i];
            if (!countBySku["$" + order.sku]) { missingImages.push(order); }
        }
        // 字体预检（只检查能配上的；缺字体只提醒，生成时自动用回退字体）
        var missingFonts = [], seenFont = {}, defaultTextOrders = [];
        for (i = 0; i < data.orders.length; i++) {
            if (data.orders[i].textDefaulted) { defaultTextOrders.push(data.orders[i]); }
        }
        for (i = 0; i < items.length; i++) {
            if (items[i].status !== "matched") { continue; }
            order = items[i].match.data;
            if (!seenFont["$" + order.fontPS]) {
                seenFont["$" + order.fontPS] = true;
                try { app.textFonts.getByName(order.fontPS); } catch (eF) { missingFonts.push(order.fontName + " → " + order.fontPS); }
            }
        }
        try { app.textFonts.getByName(DEFAULTS.fallbackFont); } catch (eFb) { missingFonts.push("回退字体 → " + DEFAULTS.fallbackFont); }
        return { data: data, items: items, matched: matched, skipped: skipped, duplicate: 0, ignoredCopies: 0, missingImages: missingImages, missingFonts: missingFonts, defaultTextOrders: defaultTextOrders };
    }

    function cjkRange(code) {
        return (code >= 0x2E80 && code <= 0x9FFF) || (code >= 0xF900 && code <= 0xFAFF) || (code >= 0x3000 && code <= 0x303F) || (code >= 0xFF00 && code <= 0xFFEF);
    }

    function batchDebug(st, s) {
        if (!st || !st.dbgFile) { return; }
        try { st.dbgFile.open("a"); st.dbgFile.writeln(s); st.dbgFile.close(); } catch (ignDbg2) { }
    }

    function createBatchState(cfg) {
        var st = { cfg: cfg, dbgFile: null };
        if (cfg.debugLog) {
            try {
                st.dbgFile = new File(cfg.debugLog); st.dbgFile.encoding = "UTF-8";
                st.dbgFile.open("w"); st.dbgFile.writeln("=== runBatch v2 " + stamp() + " ==="); st.dbgFile.close();
            } catch (ignDbg) { st.dbgFile = null; }
        }
        st.opts = {
            longestCM: Number(cfg.longestCM) || DEFAULTS.longestCM,
            textHeightMM: Number(cfg.textHeightMM) || DEFAULTS.textHeightMM,
            textWidthPct: Number(cfg.textWidthPct) || DEFAULTS.textWidthPct,
            gapMM: cfg.gapMM === undefined ? DEFAULTS.gapMM : Number(cfg.gapMM),
            spacingCM: cfg.spacingCM === undefined ? DEFAULTS.spacingCM : Number(cfg.spacingCM),
            colsPerRow: Number(cfg.colsPerRow) || DEFAULTS.colsPerRow,
            marginMM: DEFAULTS.marginMM,
            fallbackFont: trim(cfg.fallbackFont) || DEFAULTS.fallbackFont
        };
        var plan = buildPlan(cfg.imageFolder, cfg.excelPath);
        batchDebug(st, "plan orders=" + plan.data.orders.length + " images=" + plan.items.length + " matched=" + plan.matched + " missingFonts=" + plan.missingFonts.length + " defaultText=" + plan.defaultTextOrders.length);
        var items = plan.items, i, todo = [], skipped = [];
        for (i = 0; i < items.length; i++) {
            if (items[i].status === "matched") { todo.push(items[i]); }
            else { skipped.push((items[i].file.name || baseNameOf(items[i].file.path)) + "：" + (items[i].reason || "未匹配")); }
        }
        for (i = 0; i < plan.missingImages.length; i++) { skipped.push("缺图：" + plan.missingImages[i].sku + "（" + plan.missingImages[i].text + "）"); }
        if (!todo.length) { throw new Error("没有可配对的图片。\n" + skipped.slice(0, 20).join("\n")); }

        // 字体对象：缺字体不拦截，逐单用回退字体继续生成
        var mainFonts = {}, fb = st.opts.fallbackFont, fi;
        var fbTry = [fb, "MicrosoftYaHei", "MicrosoftYaHeiUI", "SimHei", "ArialMT"];
        var fallbackFont = null;
        for (fi = 0; fi < fbTry.length && !fallbackFont; fi++) {
            if (!fbTry[fi]) { continue; }
            try { fallbackFont = app.textFonts.getByName(fbTry[fi]); } catch (eFbTry) { }
        }
        if (!fallbackFont) { try { fallbackFont = app.textFonts[0]; } catch (eFbAny) { } }
        if (!fallbackFont) { throw new Error("当前 Illustrator 没有可用字体，无法配字。"); }
        st.opts.fallbackFont = fallbackFont.name;
        for (i = 0; i < todo.length; i++) {
            var fk = "$" + todo[i].match.data.fontPS;
            if (!mainFonts.hasOwnProperty(fk)) {
                try { mainFonts[fk] = app.textFonts.getByName(todo[i].match.data.fontPS); } catch (eFMain) { mainFonts[fk] = null; }
            }
        }
        batchDebug(st, "fonts ok fallback=" + fallbackFont.name);

        st.plan = plan; st.todo = todo; st.skipped = skipped; st.mainFonts = mainFonts; st.fallbackFont = fallbackFont;
        st.opts = st.opts;
        st.L = st.opts.longestCM * 10 * mm;
        st.targetTextH = st.opts.textHeightMM * mm;
        st.gap = st.opts.gapMM * mm;
        st.margin = st.opts.marginMM * mm;
        st.spacing = st.opts.spacingCM * 10 * mm;
        st.cols = Math.min(todo.length, st.opts.colsPerRow);
        st.rows = Math.ceil(todo.length / st.opts.colsPerRow);
        st.docW = st.margin * 2 + st.cols * st.L + (st.cols - 1) * st.spacing;
        st.docH = st.margin * 2 + st.rows * st.L + (st.rows - 1) * st.spacing;

        var prevActiveDoc = null;
        try { prevActiveDoc = app.activeDocument; } catch (ignPrevActive) { }
        st.prevActiveDoc = prevActiveDoc;
        var beforeDocs = [];
        try { for (var bdi = 0; bdi < app.documents.length; bdi++) { beforeDocs.push(app.documents[bdi]); } } catch (ignBeforeDocs) { }
        var doc = null, addErr = null;
        try { doc = app.documents.add(DocumentColorSpace.RGB, st.docW, st.docH); } catch (eAdd) { addErr = eAdd; }
        if (!doc) {
            try {
                for (var adi = 0; adi < app.documents.length; adi++) {
                    var candDoc = app.documents[adi], isOld = false;
                    for (var bdj = 0; bdj < beforeDocs.length; bdj++) { if (beforeDocs[bdj] === candDoc) { isOld = true; break; } }
                    if (!isOld) { doc = candDoc; break; }
                }
            } catch (ignRecoverDoc) { }
        }
        if (!doc) { throw addErr || new Error("新建画布失败。"); }
        st.doc = doc; st.createdDoc = true;
        try { if (app.activeDocument !== doc) { app.activeDocument = doc; } } catch (ignActivateDoc) { }
        batchDebug(st, "doc " + st.docW + "x" + st.docH);
        st.prevUI = null; st.uiRestored = false;
        try { st.prevUI = app.userInteractionLevel; } catch (ignUIRead) { }
        try { app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS; } catch (ignUISet) { }
        try { doc.rulerUnits = RulerUnits.Millimeters; } catch (ignUnits) { }
        doc.layers[0].name = "定制图文";
        var ab = doc.artboards[0].artboardRect, left = ab[0], top = ab[1];
        st.layer = doc.layers[0];
        st.left = left; st.top = top;
        st.records = []; st.ok = 0; st.failed = 0;
        st.cursorX = left + st.margin; st.cursorY = top - st.margin; st.rowBottom = st.cursorY; st.rowCount = 0;
        st.idx = 0;
        return st;
    }

    function processBatchItem(st, j) {
        var cfg = st.cfg, opts = st.opts, it = st.todo[j], d = it.match.data, fileName = (it.file.name || baseNameOf(it.file.path)), group = null, rec = null;
        try {
            var mainFont = st.mainFonts["$" + d.fontPS], usedFallbackFont = false;
            if (!mainFont) { mainFont = st.fallbackFont; usedFallbackFont = true; }
            if (!mainFont) { throw new Error("字体未加载：" + d.fontPS); }
            var itemNote = "";
            if (usedFallbackFont) { itemNote = "原字体缺失（" + d.fontName + " / " + d.fontPS + "），已用回退字体：" + st.fallbackFont.name; }
            if (d.textDefaulted) { itemNote += (itemNote ? "；" : "") + "原文为空，已用默认文字：" + d.text; }
            group = st.layer.groupItems.add();
            group.name = "定制ID_" + d.sku + "_" + fileName;
            group.note = "定制ID=" + d.sku + "\n文字=" + d.text + "\n字体=" + (usedFallbackFont ? d.fontPS + " → 回退 " + mainFont.name : d.fontPS) + "\n颜色=" + d.colorHex + "\n图片=" + it.file.path + (itemNote ? "\n提示=" + itemNote : "");
            var placed = st.doc.placedItems.add(); placed.move(group, ElementPlacement.PLACEATEND); placed.file = new File(it.file.path);
            var iw0 = placed.width, ih0 = placed.height;
            if (!(iw0 > 0 && ih0 > 0)) { throw new Error("图片尺寸无效。"); }
            var ratio = st.L / Math.max(iw0, ih0);
            placed.resize(ratio * 100, ratio * 100);
            placed.position = [0, 0];
            var ib = placed.geometricBounds, imgW = ib[2] - ib[0], imgH = ib[1] - ib[3];

            var tf = group.textFrames.add(); tf.name = "文字_" + d.sku; tf.contents = d.text;
            var rgb = new RGBColor();
            rgb.red = d.color[0]; rgb.green = d.color[1]; rgb.blue = d.color[2];
            var ca0 = tf.textRange.characterAttributes;
            ca0.textFont = mainFont; ca0.size = 100; ca0.autoLeading = false; ca0.leading = 130; ca0.fillColor = rgb;
            tf.textRange.paragraphAttributes.justification = Justification.CENTER;
            var k, code;
            for (k = 0; k < tf.contents.length; k++) {
                code = tf.contents.charCodeAt(k);
                if (cjkRange(code)) { tf.textRange.characters[k].characterAttributes.textFont = st.fallbackFont; }
            }
            // 文字宽度按图片宽度的比例来定（默认 90%），高度/字号随宽度同比放大或缩小
            var tb = tf.visibleBounds, tw = tb[2] - tb[0], th = tb[1] - tb[3];
            if (!(tw > 0 && th > 0)) { throw new Error("文字尺寸无效。"); }
            var targetTextW = imgW * opts.textWidthPct / 100;
            var curSize = tf.textRange.characterAttributes.size;
            var newSize = curSize * (targetTextW / tw);
            if (!(newSize > 0.1)) { throw new Error("文字过多，按图片宽度 90% 配字后字号过小，请缩短文字。"); }
            tf.textRange.characterAttributes.size = newSize;
            tf.textRange.characterAttributes.leading = newSize * 1.3;
            tb = tf.visibleBounds; tw = tb[2] - tb[0]; th = tb[1] - tb[3];
            // 宽度微调收敛到目标宽度
            if (tw > 0 && Math.abs(tw - targetTextW) > 0.01) {
                var fix = targetTextW / tw;
                newSize = newSize * fix;
                tf.textRange.characterAttributes.size = newSize;
                tf.textRange.characterAttributes.leading = newSize * 1.3;
                tb = tf.visibleBounds; tw = tb[2] - tb[0]; th = tb[1] - tb[3];
            }
            var maxTextW = targetTextW;
            // 水平居中于图片，文字顶边 = 图片底边 - 间距
            tf.translate(ib[0] + (imgW - tw) / 2 - tb[0], ib[3] - st.gap - tb[1]);
            var preSize = tf.textRange.characterAttributes.size, preTextW = tw;
            if (cfg.embed !== false) { placed.embed(); }
            // 群组整体缩放到最长边 = L，并迭代校正图文间距，保证缩放后实际间距仍是设定值
            var gb, gw, gh, factor, pass, totalScale = 1, gi, gt, kk, pp, ib2, tb2, actualGap, f2;
            for (pass = 0; pass < 10; pass++) {
                gb = group.visibleBounds; gw = gb[2] - gb[0]; gh = gb[1] - gb[3];
                if (!(gw > 0 && gh > 0)) { throw new Error("图文群组尺寸无效。"); }
                if (Math.abs(Math.max(gw, gh) - st.L) > 0.02) {
                    factor = st.L / Math.max(gw, gh);
                    group.resize(factor * 100, factor * 100, true, true, true, true, factor * 100);
                    totalScale *= factor;
                }
                gi = null; gt = null;
                for (kk = 0; kk < group.pageItems.length; kk++) {
                    pp = group.pageItems[kk];
                    if (pp.typename === "TextFrame") { gt = pp; }
                    else if (pp.typename === "RasterItem" || pp.typename === "PlacedItem") { gi = pp; }
                }
                if (!gi || !gt) { break; }
                ib2 = gi.visibleBounds; tb2 = gt.visibleBounds;
                actualGap = ib2[3] - tb2[1];
                if (Math.abs(actualGap - st.gap) < 0.01) { break; }
                gt.translate(0, actualGap - st.gap);
                gb = group.visibleBounds; gw = gb[2] - gb[0]; gh = gb[1] - gb[3];
                f2 = st.L / Math.max(gw, gh);
                group.resize(f2 * 100, f2 * 100, true, true, true, true, f2 * 100);
                totalScale *= f2;
            }
            gb = group.visibleBounds; gw = gb[2] - gb[0]; gh = gb[1] - gb[3];
            if (Math.abs(Math.max(gw, gh) - st.L) > 0.1) { throw new Error("图文群组最终最长边未达到 " + opts.longestCM + "cm。"); }
            // 按实际成品尺寸平铺：每行固定个数，横向/纵向实际间距都是 spacing（默认 1cm）
            if (st.rowCount >= opts.colsPerRow) {
                st.cursorX = st.left + st.margin;
                st.cursorY = st.rowBottom - st.spacing;
                st.rowBottom = st.cursorY;
                st.rowCount = 0;
            }
            group.translate(st.cursorX - gb[0], st.cursorY - gb[1]);
            st.cursorX += gw + st.spacing;
            if (st.cursorY - gh < st.rowBottom) { st.rowBottom = st.cursorY - gh; }
            st.rowCount++;
            rec = { name: fileName, id: d.sku, text: d.text, status: "成功", font: usedFallbackFont ? mainFont.name : d.fontPS, fontName: d.fontName, color: d.colorHex, fontSize: preSize * totalScale, textWmm: preTextW * totalScale / mm, maxTextWmm: maxTextW * totalScale / mm, groupWmm: gw / mm, groupHmm: gh / mm, reason: itemNote };
            st.ok++;
        } catch (eItem) {
            if (group) { try { group.remove(); } catch (ign1) { } }
            st.failed++;
            rec = { name: fileName, id: d.sku ? d.sku : "", text: d.text ? d.text : "", status: "失败", font: d.fontPS ? d.fontPS : "", fontName: d.fontName ? d.fontName : "", color: d.colorHex ? d.colorHex : "", fontSize: 0, textWmm: 0, maxTextWmm: 0, groupWmm: 0, groupHmm: 0, reason: (itemNote ? itemNote + "；" : "") + String(eItem.message || eItem) };
            batchDebug(st, "item " + j + " FAILED: " + String(eItem.message || eItem) + " line " + eItem.line);
        }
        st.records.push(rec);
    }

    function restoreBatchUI(st) {
        if (!st || st.uiRestored) { return; }
        st.uiRestored = true;
        try { if (st.prevUI !== null && st.prevUI !== undefined) { app.userInteractionLevel = st.prevUI; } } catch (ignRestoreUI) { }
    }

    function abortBatch(st, closeDoc) {
        restoreBatchUI(st);
        if (closeDoc) {
            try { if (st && st.doc && st.createdDoc) { st.doc.close(SaveOptions.DONOTSAVECHANGES); } } catch (ignCloseCreated) { }
            try { if (st && st.prevActiveDoc && st.prevActiveDoc.typename === "Document" && st.prevActiveDoc !== st.doc) { app.activeDocument = st.prevActiveDoc; } } catch (ignRestoreActive) { }
        }
    }

    function finishBatch(st) {
        restoreBatchUI(st);
        var cfg = st.cfg, records = st.records, skipped = st.skipped, plan = st.plan, ok = st.ok, failed = st.failed, j, rec;
        var outDir = cfg.outDir;
        if (!outDir) { outDir = new Folder(cfg.imageFolder).fsName + "/配字输出"; }
        var outFolder = new Folder(outDir); if (!outFolder.exists) { outFolder.create(); }
        var ts = stamp();
        var reportFile = new File(outDir + "/配字报告_" + ts + ".tsv");
        var lines = ["状态\t图片\t定制SKU\t文字\t字体\t颜色\t最终字号(pt)\t文字宽(mm)\t文字最大宽(mm)\t群组宽(mm)\t群组高(mm)\t原因"];
        for (j = 0; j < records.length; j++) {
            rec = records[j];
            lines.push([rec.status, rec.name, rec.id, rec.text, rec.font, rec.color, rec.fontSize ? rec.fontSize.toFixed(2) : "", rec.textWmm ? rec.textWmm.toFixed(2) : "", rec.maxTextWmm ? rec.maxTextWmm.toFixed(2) : "", rec.groupWmm ? rec.groupWmm.toFixed(2) : "", rec.groupHmm ? rec.groupHmm.toFixed(2) : "", rec.reason].join("\t"));
        }
        for (j = 0; j < skipped.length; j++) { lines.push(["跳过", skipped[j], "", "", "", "", "", "", "", "", "", ""].join("\t")); }
        try { reportFile.encoding = "UTF-8"; if (reportFile.open("w")) { reportFile.write("\uFEFF" + lines.join("\r\n")); reportFile.close(); } } catch (ign5) { }
        var aiPath = "", saveErr = "";
        try {
            var aiFile = new File(outDir + "/冰箱贴图文_" + ts + ".ai");
            var so = new IllustratorSaveOptions(); so.pdfCompatible = true; so.compressed = true; so.embedLinkedFiles = true;
            st.doc.saveAs(aiFile, so);
            aiPath = aiFile.fsName;
        } catch (eSave) { saveErr = String(eSave.message || eSave); }
        try {
            var png = new ExportOptionsPNG24(); png.artBoardClipping = true; png.transparency = false; png.horizontalScale = 28; png.verticalScale = 28;
            st.doc.exportFile(new File(outDir + "/配字预览_" + ts + ".png"), ExportType.PNG24, png);
        } catch (ign6) { }
        // 保存成功后关闭本次生成的文档，释放文档内存，避免上一轮的大文档一直留在 Illustrator 里导致下一轮越来越卡
        var closedCreatedDoc = false;
        if (aiPath) {
            try {
                try { st.doc.selection = null; } catch (ignSelClear) { }
                st.doc.close(SaveOptions.DONOTSAVECHANGES);
                closedCreatedDoc = true;
            } catch (eCloseCreatedDoc) { batchDebug(st, "close created doc failed: " + String(eCloseCreatedDoc.message || eCloseCreatedDoc)); }
            try { if (st.prevActiveDoc && st.prevActiveDoc !== st.doc && st.prevActiveDoc.typename === "Document") { app.activeDocument = st.prevActiveDoc; } } catch (ignBackPrev) { }
            st.doc = null;
        }
        var fallbackCount = 0, defaultTextCount = 0;
        for (j = 0; j < records.length; j++) {
            if (records[j].status === "成功" && records[j].reason && records[j].reason.indexOf("原字体缺失") >= 0) { fallbackCount++; }
            if (records[j].status === "成功" && records[j].reason && records[j].reason.indexOf("原文为空") >= 0) { defaultTextCount++; }
        }
        var failText = [];
        for (j = 0; j < records.length && failText.length < 8; j++) { if (records[j].status === "失败") { failText.push(records[j].name + " " + records[j].reason); } }
        return "成功：" + ok + "，失败：" + failed + "，跳过：" + skipped.length + "（含缺图 " + plan.missingImages.length + " 单）" +
               (fallbackCount ? "\n字体：缺字体 " + fallbackCount + " 单已用回退字体生成（可完成后在 AI 中修改）。" : "") +
               (defaultTextCount ? "\n默认文字：文字为空 " + defaultTextCount + " 单已用「" + DEFAULTS.placeholderText + "」生成（可完成后在 AI 中修改）。" : "") +
               "\nAI：" + (aiPath || ("保存失败：" + saveErr)) + "\n报告：" + reportFile.fsName +
               (closedCreatedDoc ? "\n已自动关闭保存好的输出文档，释放内存，下一轮更顺畅。" : "") +
               "\n" + (failText.length ? ("失败项：" + failText.join("；")) : "");
    }

    function runBatch(cfg) {
        var st = createBatchState(cfg);
        try {
            for (var j = 0; j < st.todo.length; j++) { processBatchItem(st, j); }
            return finishBatch(st);
        } finally {
            restoreBatchUI(st);
        }
    }

    // 供界面使用：外部 VBS 每次只调用一小步，步与步之间 Illustrator 回到事件循环，窗口可正常响应关闭
    function prepareBatch(cfg) {
        var st = createBatchState(cfg);
        $.global.__FridgeCaptionState = st;
        $.global.__FridgeCaptionCancel = false;
        $.global.__FridgeCaptionJobResult = "";
        try { if ($.global.__FridgeCaptionProgress) { $.global.__FridgeCaptionProgress("正在准备批量任务…"); } } catch (ignPrepProg) { }
    }
    function cancelCaptionState(st) {
        abortBatch(st, true);
        $.global.__FridgeCaptionState = null;
        $.global.__FridgeCaptionJobResult = "CANCELLED";
    }
    function stepBatch() {
        var st = $.global.__FridgeCaptionState;
        if (!st) { return "DONE"; }
        if ($.global.__FridgeCaptionCancel) { cancelCaptionState(st); return "CANCELLED"; }
        try {
            if (st.idx < st.todo.length) {
                try { if ($.global.__FridgeCaptionProgress) { $.global.__FridgeCaptionProgress("正在配字并排版 " + (st.idx + 1) + "/" + st.todo.length + "：" + (st.todo[st.idx].file.name || baseNameOf(st.todo[st.idx].file.path))); } } catch (ignProg1) { }
                processBatchItem(st, st.idx);
                st.idx++;
                if ($.global.__FridgeCaptionCancel) { cancelCaptionState(st); return "CANCELLED"; }
                return "WORK";
            }
            try { if ($.global.__FridgeCaptionProgress) { $.global.__FridgeCaptionProgress("正在保存 AI、报告和预览图…"); } } catch (ignProg2) { }
            var msg = finishBatch(st);
            $.global.__FridgeCaptionJobResult = msg;
            $.global.__FridgeCaptionState = null;
            return "DONE";
        } catch (e) {
            abortBatch(st, true);
            $.global.__FridgeCaptionState = null;
            $.global.__FridgeCaptionJobResult = "ERR:" + String(e.message || e) + (e.line ? "（行 " + e.line + "）" : "");
            return "ERR";
        }
    }

    $.global.__FridgeCaptionPrepare = prepareBatch;
    $.global.__FridgeCaptionStep = stepBatch;

    // 供外部测试
    $.global.__FridgeCaptionRun = runBatch;
    $.global.__FridgeCaptionBuildPlan = buildPlan;
    $.global.__FridgeCaptionLoadOrders = loadOrdersFromXlsx;
    $.global.__FridgeCaptionFastRead = fastReadXlsx;
    $.global.__FridgeCaptionPickFolder = pickFolderDialog;

    // 静默标志只允许后台任务在刚设置后的 10 秒内跳过 UI；旧的残留标记不再影响正常拖入/脚本启动
    var captionSilentRun = false;
    try {
        if ($.global.__FridgeCaptionSilent) {
            var captionSilentAt = Number($.global.__FridgeCaptionSilentAt || 0);
            captionSilentRun = captionSilentAt > 0 && (new Date().getTime() - captionSilentAt < 10000);
        }
    } catch (ignoreSilentAt) { }
    $.global.__FridgeCaptionSilent = false;
    $.global.__FridgeCaptionSilentAt = 0;
    if (captionSilentRun) { return; }

    // ---------------- 原生文件夹选择框（默认打开当前输入框里的路径） ----------------
    function pickFolderDialog(title, startDir) {
        var dir = new Folder(Folder.temp.fsName + "/FridgePick_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000000));
        if (!dir.create()) { throw new Error("无法创建临时目录。"); }
        function psq(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
        function vbq(s) { return String(s).replace(/"/g, '""'); }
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
        if (!psFile.open("w")) { removeDirQuiet(dir); throw new Error("无法创建文件夹选择脚本。"); }
        psFile.write("\uFEFF" + lines.join("\r\n")); psFile.close();
        var vbsFile = new File(dir.fsName + "/launch.vbs"); vbsFile.encoding = "UTF-8";
        if (!vbsFile.open("w")) { removeDirQuiet(dir); throw new Error("无法创建文件夹选择启动器。"); }
        vbsFile.write("Option Explicit\r\nOn Error Resume Next\r\nDim ws, fso, f\r\nSet ws = CreateObject(\"WScript.Shell\")\r\nws.Run \"powershell.exe -NoLogo -NoProfile -NonInteractive -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File \"\"" + vbq(psFile.fsName) + "\"\"\", 0, True\r\nSet fso = CreateObject(\"Scripting.FileSystemObject\")\r\nSet f = fso.CreateTextFile(\"" + vbq(doneFile.fsName) + "\", True)\r\nf.Close\r\n");
        vbsFile.close();
        var launched = false;
        try { launched = vbsFile.execute(); } catch (ignLaunch) { launched = false; }
        if (!launched) { removeDirQuiet(dir); throw new Error("无法打开文件夹选择窗口。"); }
        var started = new Date().getTime();
        while (!doneFile.exists) {
            if (new Date().getTime() - started > 600000) { removeDirQuiet(dir); throw new Error("文件夹选择超时。"); }
            $.sleep(50);
        }
        var chosen = "";
        try { chosen = trim(readUtf8Text(resultFile.fsName)); } catch (ignReadRes) { chosen = ""; }
        removeDirQuiet(dir);
        if (!chosen) { return null; }
        return new Folder(chosen);
    }

    function launchCaptionHostWindow() {
        var tempDir = Folder.temp;
        var stamp = new Date().getTime() + "_" + Math.floor(Math.random() * 1000000);
        var bootJsx = new File(tempDir.fsName + "/FridgeCaptionHost_" + stamp + ".jsx");
        var bootVbs = new File(tempDir.fsName + "/FridgeCaptionHost_" + stamp + ".vbs");
        var selfPath = new File($.fileName).fsName.replace(/\\/g, "/");
        var jsCode = "$.global.__FridgeCaptionHostBoot = true;\ntry {\n    $.evalFile(new File(\"" + selfPath.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + "\"));\n} finally {\n    $.global.__FridgeCaptionHostBoot = false;\n}\n";
        bootJsx.encoding = "UTF-8";
        if (!bootJsx.open("w")) { throw new Error("无法写入界面启动文件。"); }
        try { bootJsx.write(jsCode); } finally { bootJsx.close(); }
        var vbsCode = "Option Explicit\r\nOn Error Resume Next\r\nDim app, fso\r\nSet app = CreateObject(\"Illustrator.Application\")\r\nIf Err.Number = 0 Then\r\n  app.DoJavaScriptFile \"" + String(bootJsx.fsName).replace(/"/g, '""') + "\"\r\nEnd If\r\nSet fso = CreateObject(\"Scripting.FileSystemObject\")\r\nfso.DeleteFile \"" + String(bootJsx.fsName).replace(/"/g, '""') + "\", True\r\nfso.DeleteFile WScript.ScriptFullName, True\r\n";
        bootVbs.encoding = "UTF-8";
        if (!bootVbs.open("w")) { throw new Error("无法写入界面启动脚本。"); }
        try { bootVbs.write(vbsCode); } finally { bootVbs.close(); }
        var launched = false;
        try { launched = bootVbs.execute(); } catch (eLaunch) { launched = false; }
        if (!launched) { throw new Error("无法启动插件窗口宿主进程。"); }
    }
    // 拖入 Illustrator 时脚本在临时引擎中运行，非模态面板会在脚本返回后被销毁；交给 COM 主引擎打开并常驻
    if (!$.global.__FridgeCaptionHostBoot) {
        try { $.global.__FridgeCaptionHostBoot = false; } catch (ignHB0) { }
        try { launchCaptionHostWindow(); } catch (eHost) { alert("插件启动失败：" + String(eHost.message || eHost)); }
        return;
    }
    $.global.__FridgeCaptionHostBoot = false;

    // ---------------- UI ----------------
    // 用非模态 palette，窗口保留时不会锁住 Illustrator / 其他软件，可继续操作
    // 关闭旧窗口前先摘掉它的 onClose，避免旧窗口的关闭回调把新窗口的全局引用清空后导致“闪一下就没了”
    try {
        var oldCaptionWin = $.global.__FridgeCaptionWin;
        if (oldCaptionWin) {
            try { oldCaptionWin.onClose = null; } catch (ignOldCb) { }
            try { oldCaptionWin.close(0); } catch (ignOldWin) { }
        }
    } catch (ignOldWin2) { }
    var win = new Window("palette", SCRIPT_TITLE); win.orientation = "column"; win.alignChildren = ["fill", "top"]; win.spacing = 8; win.margins = 16;
    $.global.__FridgeCaptionWin = win;
    win.onClose = function () { try { $.global.__FridgeCaptionCancel = true; } catch (ignCloseCancel) { } try { if ($.global.__FridgeCaptionWin === win) { $.global.__FridgeCaptionWin = null; } } catch (ignCloseCb) { } try { win.onClose = null; } catch (ignCloseSelf) { } return true; };
    function defaultWorkDir() { if (!DEFAULT_WORK) { return ""; } var d = new Folder(DEFAULT_WORK); return d.exists ? d.fsName : ""; }
    function prefsFile() { return new File(Folder.userData.fsName + "/FridgeCaption_v2_prefs.txt"); }
    function loadPrefs() {
        var p = {};
        try {
            var f = prefsFile();
            if (f.exists) {
                f.encoding = "UTF-8";
                if (f.open("r")) {
                    var txt = f.read(); f.close();
                    var ls = String(txt).replace(/^\uFEFF/, "").split(/\r\n|\n|\r/), i, k, idx;
                    for (i = 0; i < ls.length; i++) {
                        idx = ls[i].indexOf("=");
                        if (idx > 0) { k = trim(ls[i].substring(0, idx)); p[k] = trim(ls[i].substring(idx + 1)); }
                    }
                }
            }
        } catch (ignP) { }
        return p;
    }
    function savePrefs(imgDir, xlsxPath, outDir) {
        try {
            var f = prefsFile(); f.encoding = "UTF-8";
            if (f.open("w")) {
                f.write("lastImageFolder=" + String(imgDir || "") + "\r\nlastExcelPath=" + String(xlsxPath || "") + "\r\nlastOutDir=" + String(outDir || "") + "\r\n");
                f.close();
            }
        } catch (ignS) { }
    }
    var savedPrefs = loadPrefs();
    var defaultDir = defaultWorkDir();
    var defaultImgDir = (savedPrefs.lastImageFolder && new Folder(savedPrefs.lastImageFolder).exists) ? savedPrefs.lastImageFolder : (defaultDir ? defaultDir + "/图片" : "");
    var defaultXlsx = (savedPrefs.lastExcelPath && new File(savedPrefs.lastExcelPath).exists) ? savedPrefs.lastExcelPath : "";
    if (!new File(defaultXlsx).exists) { defaultXlsx = ""; }
    var defaultOutDir = (savedPrefs.lastOutDir && new Folder(savedPrefs.lastOutDir).exists) ? savedPrefs.lastOutDir : (defaultImgDir ? defaultImgDir + "/配字输出" : "");

    win.add("statictext", undefined, "1. 选择处理好的图片文件夹（文件名里带定制SKU即可，每单一张；PNG/JPG/TIFF/PSD/BMP）");
    var g1 = win.add("group"); var folderPath = g1.add("edittext", undefined, defaultImgDir); folderPath.characters = 52; var chooseFolder = g1.add("button", undefined, "选择文件夹");
    win.add("statictext", undefined, "2. 输出文件夹（默认在所选图片文件夹下自动新建「配字输出」，也可以自己选择其他文件夹）");
    var go = win.add("group"); var outDirPath = go.add("edittext", undefined, defaultOutDir); outDirPath.characters = 52; var chooseOutDir = go.add("button", undefined, "选择输出文件夹");
    win.add("statictext", undefined, "3. 选择这一批对应的定制内容 Excel 原表（.xlsx，含 定制SKU/文字内容/文字颜色/字体）");
    var gx = win.add("group"); var excelPath = gx.add("edittext", undefined, defaultXlsx); excelPath.characters = 52; var chooseExcel = gx.add("button", undefined, "选择Excel");
    var info = win.add("statictext", undefined, "选好图片文件夹和 Excel 后点「预览匹配」。", { multiline: true }); info.preferredSize = [580, 30];

    var pn = win.add("panel", undefined, "统一标准（可改）"); pn.alignChildren = "left";
    var g2 = pn.add("group");
    g2.add("statictext", undefined, "成品最长边(cm)"); var inpL = g2.add("edittext", undefined, "8"); inpL.characters = 4;
    g2.add("statictext", undefined, "  文字宽度(图片宽%)"); var inpPct = g2.add("edittext", undefined, "90"); inpPct.characters = 4;
    g2.add("statictext", undefined, "  图文间距(mm)"); var inpGap = g2.add("edittext", undefined, "1"); inpGap.characters = 4;
    var g3 = pn.add("group");
    g3.add("statictext", undefined, "成品间距(cm)"); var inpSpace = g3.add("edittext", undefined, "2"); inpSpace.characters = 4;
    g3.add("statictext", undefined, "  每行个数"); var inpCols = g3.add("edittext", undefined, "12"); inpCols.characters = 4;
    pn.add("statictext", undefined, "字体和颜色逐单按 Excel；文字宽度固定为图片宽度的 90%（字高随宽度自动），成品实际间距 2cm。");

    var preview = win.add("listbox", undefined, [], { numberOfColumns: 6, showHeaders: true, columnTitles: ["图片", "定制SKU", "文字", "字体", "颜色", "状态"], columnWidths: [150, 95, 150, 95, 55, 60] });
    preview.preferredSize = [580, 150];
    var status = win.add("statictext", undefined, "尚未预览。", { multiline: true }); status.preferredSize = [580, 26];
    var errorBox = win.add("edittext", undefined, "", { multiline: true, readonly: true, scrolling: true }); errorBox.preferredSize = [580, 54];
    var ag = win.add("group"); ag.alignment = "right";
    var btnPreview = ag.add("button", undefined, "预览匹配"); var btnCancel = ag.add("button", undefined, "关闭", { name: "cancel" }); var btnRun = ag.add("button", undefined, "开始配字并群组"); btnRun.enabled = false;
    var plan = null, cfg = null;

    btnCancel.onClick = function () {
        try { $.global.__FridgeCaptionCancel = true; } catch (ignCloseCancelBtn) { }
        try { $.global.__FridgeCaptionWin = null; } catch (ignCloseG) { }
        try { win.onClose = null; } catch (ignCloseCb2) { }
        try { win.close(0); } catch (ignCloseErr) { }
    };
    $.global.__FridgeCaptionProgress = function (text) {
        try { $.global.__FridgeCaptionJobProgress = String(text); } catch (ignProgStore) { }
        try { if ($.global.__FridgeCaptionWin === win) { status.text = String(text); } } catch (ignProgText) { }
        try { if ($.global.__FridgeCaptionWin === win) { win.update(); } } catch (ignProgUpd) { }
    };
    function doPreview() {
        btnRun.enabled = false; preview.removeAll(); plan = null; errorBox.text = ""; status.text = "正在扫描并匹配…"; win.update();
        try {
            var folderStr = trim(folderPath.text), xlsxStr = trim(excelPath.text);
            if (!folderStr) { throw new Error("请先选择处理好的图片文件夹。"); }
            if (!xlsxStr) { throw new Error("请先选择这一批对应的定制内容 Excel（.xlsx）。"); }
            if (!new File(xlsxStr).exists) { throw new Error("Excel 文件不存在：" + xlsxStr); }
            plan = buildPlan(folderStr, xlsxStr);
            var items = plan.items, shown = 0, i, row, st;
            for (i = 0; i < items.length; i++) {
                st = items[i].status;
                if (shown < 300) {
                    row = preview.add("item");
                    var cells = [
                        (items[i].file.name || baseNameOf(items[i].file.path)),
                        items[i].match.sku || "",
                        items[i].match.data ? items[i].match.data.text : (items[i].reason || ""),
                        items[i].match.data ? items[i].match.data.fontPS : "",
                        items[i].match.data ? items[i].match.data.colorHex : "",
                        st === "matched" ? "已匹配" : (st === "copy" ? "副本忽略" : (st === "duplicate" ? "重复" : (st === "ambiguous" ? "歧义" : "未匹配")))
                    ];
                    var si = row.subItems;
                    if (si && si.length >= 6) {
                        for (var cc = 0; cc < 6; cc++) { si[cc].text = cells[cc]; }
                    } else if (si && si.length >= 5) {
                        // Illustrator ScriptUI：第一列是 item.text，其余 5 列在 subItems[0..4]
                        row.text = cells[0];
                        for (var c2 = 1; c2 < 6; c2++) { si[c2 - 1].text = cells[c2]; }
                    } else {
                        row.text = cells[0] + " | " + cells[1] + " | " + cells[2] + " | " + cells[5];
                    }
                    shown++;
                }
            }
            status.text = "Excel「" + baseNameOf(xlsxStr) + "」" + plan.data.orders.length + " 单；图片 " + items.length + " 张；可配 " + plan.matched + " 张（每张图各做一个成品）；缺图 " + plan.missingImages.length + " 单；未匹配/异常 " + (items.length - plan.matched) + " 张；缺字体 " + plan.missingFonts.length + " 个；默认文字 " + plan.defaultTextOrders.length + " 单。";
            var errs = [], notes = [];
            for (i = 0; i < plan.missingFonts.length; i++) { notes.push("缺字体（仅提醒，将用回退字体生成）：" + plan.missingFonts[i]); }
            for (i = 0; i < plan.defaultTextOrders.length && i < 6; i++) { notes.push("文字为空，已用默认文字「" + DEFAULTS.placeholderText + "」：" + plan.defaultTextOrders[i].sku); }
            if (plan.missingFonts.length) { notes.push("缺字体不影响开始：生成时自动用回退字体「" + DEFAULTS.fallbackFont + "」，完成后可在 AI 中修改。"); }
            for (i = 0; i < plan.missingImages.length && errs.length < 8; i++) { errs.push("缺图：" + plan.missingImages[i].sku + " " + plan.missingImages[i].text); }
            for (i = 0; i < items.length && errs.length < 12; i++) { if (items[i].status !== "matched" && items[i].status !== "copy") { errs.push((items[i].file.name || baseNameOf(items[i].file.path)) + "：" + (items[i].reason || "未匹配")); } }
            var allMsgs = errs.concat(notes);
            if (allMsgs.length) { errorBox.text = allMsgs.join("\n"); }
            if (!plan.matched) { errorBox.text = (errorBox.text ? errorBox.text + "\n" : "") + "没有可配对的图片，请检查文件名里是否含 Excel 中的定制SKU。"; return; }
            btnRun.enabled = true;
        } catch (e) { status.text = "预览失败。"; errorBox.text = String(e.message || e); }
    }
    btnPreview.onClick = doPreview;
    chooseFolder.onClick = function () {
        var startDir = null;
        try {
            var cur = trim(folderPath.text);
            if (cur) {
                var cd = new Folder(cur);
                if (cd.exists) { startDir = cd; }
                else if (cd.parent && cd.parent.exists) { startDir = cd.parent; }
            }
        } catch (ignStart) { }
        var f = null;
        try { f = pickFolderDialog("选择处理好的图片文件夹", startDir ? startDir.fsName : trim(folderPath.text)); }
        catch (ignDlg) { try { f = Folder.selectDialog("选择处理好的图片文件夹"); } catch (ignDlg2) { f = null; } }
        if (!f) { return; }
        folderPath.text = f.fsName;
        outDirPath.text = f.fsName + "/配字输出";
        // 选择图片文件夹时自动在文件夹本身、上一级、上两级查找唯一的批次 Excel（.xlsx）
        try {
            var dirs = [f, f.parent, f.parent && f.parent.parent], found = [], di, fs, k, nf, seenPath = {};
            for (di = 0; di < dirs.length; di++) {
                if (!dirs[di]) { continue; }
                fs = dirs[di].getFiles("*.xlsx");
                for (k = 0; k < fs.length; k++) {
                    nf = fs[k];
                    if (nf instanceof Folder || /^\~/.test(nf.name)) { continue; }
                    if (!seenPath["$" + nf.fsName]) { seenPath["$" + nf.fsName] = true; found.push(nf); }
                }
            }
            if (found.length === 1) { excelPath.text = found[0].fsName; }
        } catch (ignFind) { }
        savePrefs(trim(folderPath.text), trim(excelPath.text), trim(outDirPath.text));
        doPreview();
    };
    chooseOutDir.onClick = function () {
        var startDir = null;
        try {
            var cur = trim(outDirPath.text);
            if (cur) {
                var cd = new Folder(cur);
                if (cd.exists) { startDir = cd; }
                else if (cd.parent && cd.parent.exists) { startDir = cd.parent; }
            }
        } catch (ignOutStart) { }
        if (!startDir) {
            try {
                var fd = trim(folderPath.text);
                if (fd && new Folder(fd).exists) { startDir = new Folder(fd); }
            } catch (ignOutFolder) { }
        }
        var f = null;
        try { f = pickFolderDialog("选择输出文件夹", startDir ? startDir.fsName : trim(outDirPath.text)); }
        catch (ignOutDlg) { try { f = Folder.selectDialog("选择输出文件夹"); } catch (ignOutDlg2) { f = null; } }
        if (!f) { return; }
        outDirPath.text = f.fsName;
        savePrefs(trim(folderPath.text), trim(excelPath.text), trim(outDirPath.text));
        errorBox.text = "";
    };
    chooseExcel.onClick = function () {
        var startDir = null;
        try {
            var curX = trim(excelPath.text);
            if (curX) {
                var xf = new File(curX);
                if (xf.parent && xf.parent.exists) { startDir = xf.parent; }
            }
            if (!startDir) {
                var fd = trim(folderPath.text);
                if (fd && new Folder(fd).exists) { startDir = new Folder(fd); }
            }
        } catch (ignStartX) { }
        try { if (startDir) { Folder.current = startDir; } } catch (ignCurX) { }
        var f = File.openDialog("选择这一批对应的定制内容 Excel（.xlsx）", "*.xlsx");
        if (!f) { return; }
        excelPath.text = f.fsName;
        savePrefs(trim(folderPath.text), trim(excelPath.text), trim(outDirPath.text));
        doPreview();
    };
    function completeJob(raw, isErr) {
        var msg = String(raw === undefined || raw === null ? "" : raw).replace(/^\s+|\s+$/g, "");
        try { $.global.__FridgeCaptionJobDone = null; } catch (ignClearDone) { }
        try { $.global.__FridgeCaptionProgress = null; } catch (ignClearProg) { }
        if (msg === "CANCELLED") { return; }
        if (isErr || msg.indexOf("ERR:") === 0) {
            msg = msg.replace(/^ERR:/, "");
            status.text = "配字中断。";
            errorBox.text = msg;
        } else {
            status.text = "已完成。窗口保留，可继续调整或关闭。";
            errorBox.text = msg;
        }
        btnRun.enabled = !!plan; btnPreview.enabled = true;
        try { win.update(); } catch (ignWU) { }
    }
    btnRun.onClick = function () {
        if (!plan) { return; }
        var o;
        try {
            var outDir = trim(outDirPath.text);
            if (!outDir) { outDir = new Folder(trim(folderPath.text)).fsName + "/配字输出"; outDirPath.text = outDir; }
            o = {
                longestCM: Number(inpL.text), textHeightMM: DEFAULTS.textHeightMM, gapMM: Number(inpGap.text),
                textWidthPct: Number(inpPct.text), spacingCM: Number(inpSpace.text), colsPerRow: Number(inpCols.text),
                fallbackFont: DEFAULTS.fallbackFont, imageFolder: trim(folderPath.text), excelPath: trim(excelPath.text),
                outDir: outDir
            };
            if (!(o.longestCM >= 1 && o.longestCM <= 30)) { throw new Error("成品最长边范围 1–30cm。"); }
            if (!(o.gapMM >= 0 && o.gapMM <= 50)) { throw new Error("图文间距范围 0–50mm。"); }
            if (!(o.textWidthPct >= 5 && o.textWidthPct <= 100)) { throw new Error("文字宽度百分比范围 5–100%。"); }
            if (!(o.spacingCM >= 0 && o.spacingCM <= 10)) { throw new Error("成品间距范围 0–10cm。"); }
            if (!(Math.floor(o.colsPerRow) === o.colsPerRow && o.colsPerRow >= 1 && o.colsPerRow <= 50)) { throw new Error("每行个数需为 1–50 的整数。"); }
        } catch (e) { errorBox.text = String(e.message || e); return; }
        savePrefs(o.imageFolder, o.excelPath, o.outDir);
        cfg = o;
        btnRun.enabled = false; btnPreview.enabled = false;
        status.text = "正在配字并排版，请稍候…"; errorBox.text = ""; win.update();
        // 关键：不能直接在 palette 按钮回调里建文档/跑批（app.documents.add 会抛 “there is no document”）。
        // 改为把参数写成任务文件，由外部 VBS 通过 Illustrator 脚本接口执行；这条路线已验证可完整跑通。
        function qs(v) { return '"' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n") + '"'; }
        var selfPath = "";
        try { selfPath = new File($.fileName).fsName.replace(/\\/g, "/"); } catch (ignSelfPath) { }
        if (!selfPath) { completeJob("ERR:无法定位插件所在文件夹，请通过 Illustrator「文件 > 脚本」运行本插件。", true); return; }
        var scriptDir = selfPath.replace(/\/[^\/]*$/, "");
        var helper = new File(scriptDir + "/执行配字任务.vbs");
        if (!helper.exists) { completeJob("ERR:找不到辅助执行器：" + helper.fsName, true); return; }
        var cfgStr = "{longestCM:" + Number(o.longestCM) +
            ",textHeightMM:" + Number(o.textHeightMM) +
            ",textWidthPct:" + Number(o.textWidthPct) +
            ",gapMM:" + Number(o.gapMM) +
            ",spacingCM:" + Number(o.spacingCM) +
            ",colsPerRow:" + Number(o.colsPerRow) +
            ",marginMM:" + Number(DEFAULTS.marginMM) +
            ",fallbackFont:" + qs(o.fallbackFont) +
            ",imageFolder:" + qs(o.imageFolder) +
            ",excelPath:" + qs(o.excelPath) +
            ",outDir:" + qs(o.outDir) +
            ",silent:false}";
        var jobCode = "try{ $.global.__FridgeCaptionSilent = true; $.global.__FridgeCaptionSilentAt = new Date().getTime(); try{ $.evalFile(new File(" + qs(selfPath) + ")); }catch(eEval){ $.global.__FridgeCaptionSilent = false; $.global.__FridgeCaptionSilentAt = 0; throw eEval; } $.global.__FridgeCaptionSilent = false; $.global.__FridgeCaptionSilentAt = 0; $.global.__FridgeCaptionState = null; $.global.__FridgeCaptionCancel = false; $.global.__FridgeCaptionJobResult = ''; var __cfg = " + cfgStr + "; $.global.__FridgeCaptionPrepare(__cfg); } catch(e) { $.global.__FridgeCaptionSilent = false; $.global.__FridgeCaptionSilentAt = 0; $.global.__FridgeCaptionState = null; $.global.__FridgeCaptionJobResult = 'ERR:' + String(e.message || e) + (e.line ? '（行 ' + e.line + '）' : ''); }";
        try {
            var jobFile = new File(Folder.userData.fsName + "/FridgeCaption_job.jsx");
            jobFile.encoding = "UTF-8";
            if (!jobFile.open("w")) { throw new Error("无法写入任务文件：" + jobFile.fsName); }
            jobFile.write(jobCode); jobFile.close();
        } catch (eJob) { completeJob("ERR:" + String(eJob.message || eJob), true); return; }
        $.global.__FridgeCaptionJobResult = "";
        $.global.__FridgeCaptionJobDone = function () { completeJob($.global.__FridgeCaptionJobResult, false); };
        try {
            var launched = helper.execute();
            if (!launched) { completeJob("ERR:启动辅助执行器失败。", true); }
        } catch (eEx) {
            completeJob("ERR:" + String(eEx.message || eEx), true);
        }
    };
    try { win.center(); } catch (ignCenter) { }
    win.show();
    $.global.__FridgeCaptionWin = win;
}());