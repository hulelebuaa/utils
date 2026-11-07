(function (root) {
  'use strict';

  root.DevFileProcessing = function (file, mode, p, onProgress, yieldBetweenChunks) {
    var chunkSize = 262144, parts = [], decoder = new TextDecoder('utf-8', {fatal:true});
    var count = 0, sum = 0, xor = 0, state = p ? p.init : 0;
    var nibble = -1, group = 0, prefix = false, first = true;
    var line = 1, column = 0, afterCR = false;

    function consume(bytes) {
      count += bytes.length;
      if (mode === 'to-bin') parts.push(bytes);
      else {
        state = DevCore.crc(bytes, Object.assign({}, p, {init:state, xorout:0, refout:p.refin}));
        for (var i = 0; i < bytes.length; i++) {
          sum = (sum + bytes[i]) >>> 0;
          xor ^= bytes[i];
        }
      }
    }

    function invalidHex(message) {
      return Error('第 ' + line + ' 行、第 ' + Math.max(1, column) + ' 列：' + message);
    }

    function parse(text, final) {
      var out = new Uint8Array(Math.ceil(text.length / 2) + 1), used = 0;
      for (var i = 0; i < text.length; i++) {
        var c = text[i];
        column++;
        if (first && c === ':') throw invalidHex('不支持 Intel HEX 记录，请使用纯 HEX 字节文本。');
        if (/[\s,:-]/.test(c)) {
          if (nibble !== -1 || (prefix && group === 0)) throw invalidHex('十六进制字节必须成对输入，例如 01 0A FF。');
          group = 0;
          prefix = false;
          if (c === '\r' || c === '\n') {
            if (c === '\r' || !afterCR) line++;
            column = 0;
          }
          afterCR = c === '\r';
          if (!/\s/.test(c)) first = false;
          continue;
        }
        first = false;
        afterCR = false;
        if ((c === 'x' || c === 'X') && group === 1 && nibble === 0 && !prefix) {
          prefix = true;
          group = 0;
          nibble = -1;
          continue;
        }
        if (!/^[0-9a-f]$/i.test(c)) {
          var character = c.charCodeAt(0) < 32 ? '控制字符 U+' + DevCore.hex(c.charCodeAt(0), 16) : '字符 ' + JSON.stringify(c);
          throw invalidHex('发现无效' + character + '。纯 HEX 文本只能包含十六进制字节、0x 前缀和分隔符。');
        }
        var n = parseInt(c, 16);
        group++;
        if (nibble === -1) nibble = n;
        else { out[used++] = (nibble << 4) | n; nibble = -1; }
      }
      if (final && (nibble !== -1 || (prefix && group === 0))) throw invalidHex('文件末尾有不完整的 HEX 字节，必须成对输入。');
      if (used) consume(out.slice(0, used));
    }

    function decode(bytes, offset) {
      try { return bytes ? decoder.decode(bytes, {stream:true}) : decoder.decode(); }
      catch (_) {
        var where = bytes ? '读取第 ' + (offset + 1) + '–' + (offset + bytes.length) + ' 字节时' : '在文件末尾';
        throw Error(where + '发现无效或不完整的 UTF-8 编码。请选择以 UTF-8 保存的纯 HEX 文本文件。');
      }
    }

    function finish() {
      if (mode === 'crc' || mode === 'to-bin') parse(decode(), true);
      if (!count && mode !== 'crc-binary') throw Error(mode === 'to-hex' ? '文件为空，没有可转换的字节。' : '文件没有 HEX 字节，请输入类似 00 0A FF 的纯 HEX 文本。');
      if (mode === 'crc' || mode === 'crc-binary') {
        if (p.refin !== p.refout) state = DevCore.reflect(state, p.width);
        var mask = p.width === 32 ? 0xffffffff : Math.pow(2, p.width) - 1;
        return {crc:((state ^ p.xorout) & mask) >>> 0, count:count, sums:{sum8:sum & 255, sum16:sum & 65535, sum32:sum >>> 0, xor8:xor, lrc:(-sum) & 255}};
      }
      return {blob:new Blob(parts, {type:mode === 'to-bin' ? 'application/octet-stream' : 'text/plain;charset=utf-8'}), count:count};
    }

    function step(offset) {
      if (offset >= file.size) return finish();
      return Promise.resolve().then(function () {
        return file.slice(offset, offset + chunkSize).arrayBuffer();
      }).catch(function () {
        throw Error('无法读取文件的第 ' + (offset + 1) + '–' + Math.min(file.size, offset + chunkSize) + ' 字节。请重新选择文件后重试。');
      }).then(function (buffer) {
        var bytes = new Uint8Array(buffer), next = offset + bytes.length;
        if (!bytes.length) throw Error('文件读取意外结束，请重新选择文件后重试。');
        if (mode === 'to-hex') {
          parts.push((offset ? '\n' : '') + DevCore.bytesHex(bytes));
          count += bytes.length;
        } else if (mode === 'crc-binary') consume(bytes);
        else parse(decode(bytes, offset), false);
        if (onProgress) onProgress(Math.min(1, next / file.size));
        if (yieldBetweenChunks && next < file.size) {
          return new Promise(function (resolve) { setTimeout(resolve, 0); }).then(function () { return step(next); });
        }
        return step(next);
      });
    }
    return Promise.resolve().then(function () { return step(0); });
  };
})(typeof self === 'undefined' ? globalThis : self);
