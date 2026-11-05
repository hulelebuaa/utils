// This page is opened by IE, so keep all JavaScript compatible with ES5.
(function () {
  var address = document.getElementById('browser-address');
  var button = document.getElementById('select-address');
  var help = document.getElementById('address-help');
  var original = /(?:^\?|&)from=([^&]*)/.exec(window.location.search);
  address.value = window.location.protocol + '//' + window.location.host + window.location.pathname.replace(/[^/]*$/, '');
  if (original) {
    try {
      var link = document.createElement('a');
      link.href = decodeURIComponent(original[1]);
      if (/^https?:$/.test(link.protocol) && link.host === window.location.host) {
        address.value = link.href;
      }
    } catch (ignored) { /* Keep the local toolbox address if the query is malformed. */ }
  }
  button.onclick = function () {
    address.focus();
    address.select();
    help.innerHTML = '地址已选中，请按 Ctrl+C 复制，然后在其他浏览器中按 Ctrl+V 粘贴。';
  };
}());
