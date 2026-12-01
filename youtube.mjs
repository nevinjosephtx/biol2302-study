let apiPromise;

function loadApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      window.onYouTubeIframeAPIReady = () => resolve(window.YT);
      script.onerror = () => {
        script.remove();
        reject(new Error('YouTube player API unavailable'));
      };
      document.head.append(script);
    }).catch(error => {
      apiPromise = null;
      throw error;
    });
  }
  return apiPromise;
}

export function startOf(video) {
  const s = Number(video?.startSeconds);
  return Number.isFinite(s) && s > 0 ? Math.floor(s) : 0;
}

export function embedUrl(video, origin) {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(video.id)) throw new TypeError('Invalid YouTube ID.');
  const src = new URL('https://www.youtube-nocookie.com/embed/' + video.id);
  src.searchParams.set('enablejsapi', '1');
  src.searchParams.set('origin', origin);
  src.searchParams.set('start', String(startOf(video)));
  src.searchParams.set('autoplay', '1');
  src.searchParams.set('playsinline', '1');
  src.searchParams.set('rel', '0');
  return src;
}

export function watchUrl(video) {
  const url = new URL('https://www.youtube.com/watch');
  url.searchParams.set('v', video.id);
  if (video.startSeconds) url.searchParams.set('t', video.startSeconds + 's');
  return url.toString();
}

export function mountVideo(screen, video, report) {
  let player;
  let active = true;
  const iframe = document.createElement('iframe');
  iframe.id = 'youtube-frame';
  iframe.title = video.title;
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  iframe.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
  iframe.src = embedUrl(video, location.origin).toString();
  screen.replaceChildren(iframe);
  report('Loading YouTube.', false);

  const fail = message => {
    if (!active) return;
    clearTimeout(deadline);
    report(message, true);
  };
  const deadline = setTimeout(() => fail('The player did not confirm playback. Try its Play button or retry.'), 10000);
  const start = startOf(video);
  // YouTube sometimes ignores the `start` URL parameter (resume position, API re-init,
  // ads). Force the exact timestamp: seek on ready, and re-seek the first time playback
  // begins if the player is not within a second of the requested time.
  let settled = start === 0;
  const lockToStart = () => {
    if (settled || !player?.getCurrentTime) return;
    const now = player.getCurrentTime();
    if (Math.abs(now - start) > 1) player.seekTo(start, true);
    else settled = true;
  };
  loadApi().then(YT => {
    if (!active || !iframe.isConnected) return;
    player = new YT.Player(iframe, {
      events: {
        onReady: () => {
          if (!active) return;
          clearTimeout(deadline);
          report('', false);
          if (start > 0) player.seekTo(start, true);
          player.playVideo?.();
        },
        onStateChange: event => {
          if (!active || settled) return;
          if (event.data === YT.PlayerState.PLAYING) {
            lockToStart();
            // Check once more after playback settles; then leave the user free to scrub.
            setTimeout(() => { lockToStart(); settled = true; }, 1200);
          }
        },
        onError: event => {
          const blocked = [101,150].includes(event.data);
          fail(blocked ? 'The owner disabled embedded playback for this video.'
            : 'YouTube could not play this video here. Check your connection or retry.');
        },
      },
    });
  }).catch(() => fail('YouTube could not be reached. Check your connection or retry.'));

  return () => {
    active = false;
    clearTimeout(deadline);
    player?.destroy();
    screen.replaceChildren();
  };
}
