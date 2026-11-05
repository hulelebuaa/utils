'use strict';
importScripts('./core.js');
self.onmessage = event => {
  try { self.postMessage({result:DevCore.runRegex(event.data)}); }
  catch (e) { self.postMessage({error:e.message || String(e)}); }
};
