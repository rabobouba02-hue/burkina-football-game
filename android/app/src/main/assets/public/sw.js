/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "2dcf28bea9d128212de8410a001b42de"
  }, {
    "url": "pwa-512x512.png",
    "revision": "7ecf2b0530be0ab1c3cb7982aa8d0422"
  }, {
    "url": "pwa-192x192.png",
    "revision": "e20d64ff8996355b6a0a24dfe77bd20a"
  }, {
    "url": "index.html",
    "revision": "ce4e5d79ef7e44f570dede56e54302bd"
  }, {
    "url": "icon.svg",
    "revision": "b35b75740cde407f27691a11afbbbcc9"
  }, {
    "url": "favicon.ico",
    "revision": "2cce9087007f73be693d5cc371361165"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "7c4fc2b89088515ba2a4a314e6e71c30"
  }, {
    "url": "assets/index-p6kACokr.css",
    "revision": null
  }, {
    "url": "assets/index-BtSnAlgT.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "7c4fc2b89088515ba2a4a314e6e71c30"
  }, {
    "url": "favicon.ico",
    "revision": "2cce9087007f73be693d5cc371361165"
  }, {
    "url": "icon.svg",
    "revision": "b35b75740cde407f27691a11afbbbcc9"
  }, {
    "url": "pwa-192x192.png",
    "revision": "e20d64ff8996355b6a0a24dfe77bd20a"
  }, {
    "url": "pwa-512x512.png",
    "revision": "7ecf2b0530be0ab1c3cb7982aa8d0422"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "2dcf28bea9d128212de8410a001b42de"
  }, {
    "url": "manifest.webmanifest",
    "revision": "1f8ba13e9f1deebabc583d02b96f40e3"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
