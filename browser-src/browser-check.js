// Keep this entry check compatible with Internet Explorer (ES5 syntax).
(function () {
  var isIE = !!document.documentMode || /MSIE\s|Trident\//i.test(navigator.userAgent);
  if (isIE) {
    window.location.replace('./browser-notice.html?from=' + encodeURIComponent(window.location.href));
  }
}());
