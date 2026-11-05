require('core-js/stable');
require('abortcontroller-polyfill/dist/polyfill-patch-fetch');
self.JSBI = require('jsbi');
if (typeof Blob !== 'undefined') {
  ['text','arrayBuffer'].forEach(function (method) {
    if (!Blob.prototype[method]) Blob.prototype[method] = function () {
      var blob = this;
      return new Promise(function (resolve,reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = function () { reject(reader.error); };
        reader[method === 'text' ? 'readAsText' : 'readAsArrayBuffer'](blob);
      });
    };
  });
}
if (typeof Element !== 'undefined') {
  [Element.prototype,Document.prototype,DocumentFragment.prototype].forEach(function (p) {
    if (!p.replaceChildren) p.replaceChildren = function () {
      while (this.firstChild) this.removeChild(this.firstChild);
      for (var i=0;i<arguments.length;i++) this.appendChild(typeof arguments[i] === 'string' ? document.createTextNode(arguments[i]) : arguments[i]);
    };
  });
}
