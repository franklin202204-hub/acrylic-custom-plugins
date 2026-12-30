/* 仅按完整文件字节及生产参数复用已验证的刀线；不按文件名或缩略图猜测。 */
(function () {
    var entries = [], bytes = 0, points = 0, limit = 64 * 1024 * 1024, maxFile = 8 * 1024 * 1024, maxEntries = 32, pointLimit = 100000;
    var hits = 0, misses = 0, skipped = 0;
    function prepare(path, signature) {
        var file = new File(path), opened = false, content = null;
        try {
            var size = Number(file.length);
            if (!file.exists || !isFinite(size) || size <= 0 || size > maxFile) { skipped++; return null; }
            file.error = ""; file.encoding = "BINARY";
            if (!file.open("r")) { skipped++; return null; }
            opened = true; file.encoding = "BINARY";
            var value = file.read();
            if (!file.error && value.length === size && Number(file.length) === size) { content = value; }
        } catch (e) { content = null; }
        finally {
            if (opened) { try { if (file.close() === false) { content = null; } } catch (closeError) { content = null; } }
        }
        if (content === null) { skipped++; return null; }
        return { signature: String(signature), extension: String(file.name).replace(/^.*\./, "").toLowerCase(), content: content };
    }
    function find(ticket, countMiss) {
        if (!ticket) { return null; }
        for (var i = 0; i < entries.length; i++) {
            var entry = entries[i];
            if (entry.signature === ticket.signature && entry.extension === ticket.extension && entry.content === ticket.content) {
                entries.splice(i, 1); entries.unshift(entry); hits++;
                return entry.contours;
            }
        }
        if (countMiss !== false) { misses++; } return null;
    }
    function pointCount(contours) {
        var count = 0;
        function visit(data) {
            if (data.points) { count += data.points.length; }
            if (data.children) { for (var i = 0; i < data.children.length; i++) { visit(data.children[i]); } }
        }
        for (var i = 0; i < contours.length; i++) { visit(contours[i]); }
        return count;
    }
    function remember(ticket, contours) {
        if (!ticket || !contours || !contours.length) { return; }
        var addedPoints = pointCount(contours);
        if (addedPoints > pointLimit) { return; }
        while (entries.length && (entries.length >= maxEntries || bytes + ticket.content.length > limit || points + addedPoints > pointLimit)) {
            var removed = entries.pop(); bytes -= removed.content.length; points -= removed.points;
        }
        entries.unshift({ signature: ticket.signature, extension: ticket.extension, content: ticket.content, contours: contours, points: addedPoints });
        bytes += ticket.content.length; points += addedPoints;
    }
    function clear() { entries = []; bytes = 0; points = 0; }
    function stats() { return { hits: hits, misses: misses, skipped: skipped, entries: entries.length, bytes: bytes, points: points, maxEntries: maxEntries, limitBytes: limit }; }
    $.global.__ACRYLIC_CONTOUR_CACHE__ = { prepare: prepare, find: find, remember: remember, clear: clear, stats: stats };
}());
