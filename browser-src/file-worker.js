importScripts('./core.js', './file-processing.js');
self.onmessage = function (event) {
  var job = event.data;
  return DevFileProcessing(job.file, job.mode, job.p, function (progress) {
    self.postMessage({progress:progress});
  }).then(function (result) {
    self.postMessage(result);
  }, function (error) {
    self.postMessage({error:error.message});
  });
};
