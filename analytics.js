/* Visitor tracking for Koppie-Kat (PostHog, EU region).
   What is logged: the steps a visitor takes, plus a screen recording.
   What is not: uploaded photos. They are blocked from the recording with the
   "ph-no-capture" class, and request bodies (which hold the photos) are never read.

   ?ref=name      labels the visit, e.g. which job application the link was in
   ?notrack=on    switches tracking off in this browser (?notrack=off to undo) */
(function () {
  const APP = 'koppie-kat';
  const LIVE_HOST = 'koppie-kat.vercel.app';
  const TOKEN = 'phc_nKR6YxCiwo6G5Zm9WhxSK7VijbMQgs6AfjgnM6xXUKL8'; // public project token, safe in page code
  const OFF_KEY = 'kk-tracking-off';

  // No tracking on localhost, preview deployments or copies hosted elsewhere
  if (location.hostname !== LIVE_HOST) return;

  const params = new URLSearchParams(location.search);

  // Storage can be unavailable (private mode, blocked in an iframe), so never let it throw
  function readOff() { try { return localStorage.getItem(OFF_KEY) === '1'; } catch { return false; } }
  function writeOff(off) {
    try { off ? localStorage.setItem(OFF_KEY, '1') : localStorage.removeItem(OFF_KEY); } catch { /* ignore */ }
  }

  let off = readOff();
  if (params.get('notrack') === 'on') { off = true; writeOff(true); }
  if (params.get('notrack') === 'off') { off = false; writeOff(false); }

  let started = false;
  let ready = false;
  let queue = []; // steps taken before PostHog has finished loading

  function start() {
    if (started) return;
    started = true;
    const script = document.createElement('script');
    script.src = 'https://eu-assets.i.posthog.com/static/array.js';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = init;
    script.onerror = () => { queue = []; }; // ad blocker or offline: the app works as normal
    document.head.appendChild(script);
  }

  function init() {
    const ref = (params.get('ref') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);

    window.posthog.init(TOKEN, {
      api_host: 'https://eu.i.posthog.com',
      ui_host: 'https://eu.posthog.com',
      defaults: '2026-01-30',
      persistence: 'memory',     // no cookies and nothing stored on the visitor's device
      autocapture: false,        // only the named steps below, not every click
      capture_pageview: false,   // sent by hand in "loaded", after the labels are set
      disable_surveys: true,
      before_send: (event) => (off ? null : event),
      session_recording: {
        maskAllInputs: true,
        recordBody: false,       // request bodies contain the photos
        recordHeaders: false,
        // Keep timings for our own requests only, without query strings
        maskCapturedNetworkRequestFn: (request) => {
          if (!request.name || !request.name.startsWith(location.origin)) return null;
          request.name = request.name.split('?')[0];
          return request;
        },
      },
      loaded: (posthog) => {
        posthog.register({
          app: APP,
          ref: ref || 'none',
          opened_in: window.self === window.top ? 'own tab' : 'portfolio overlay',
        });
        posthog.capture('$pageview');
        ready = true;
        queue.forEach(([name, props, timestamp]) => posthog.capture(name, props, { timestamp }));
        queue = [];
      },
    });
  }

  window.kkTrack = function (name, props) {
    if (off) return;
    if (ready) window.posthog.capture(name, props);
    else queue.push([name, props, new Date()]);
  };

  function setOff(value) {
    off = value;
    writeOff(value);
    if (off) {
      queue = [];
      if (ready) window.posthog.stopSessionRecording();
    } else if (ready) {
      window.posthog.startSessionRecording();
    } else {
      start();
    }
    showNotice();
  }

  function showNotice() {
    const notice = document.getElementById('tracking-notice');
    if (!notice) return;
    notice.querySelector('.tracking-text').textContent = off
      ? 'Usage tracking is off in this browser.'
      : 'This demo logs the steps you take and records the screen, to show how it gets used. Your photos are hidden from the recording. The copy written about them is not. No cookies.';
    notice.querySelector('button').textContent = off ? 'Turn on' : 'Turn off';
    notice.hidden = false;
  }

  const button = document.querySelector('#tracking-notice button');
  if (button) button.addEventListener('click', () => setOff(!off));
  showNotice();
  if (!off) start();
})();
