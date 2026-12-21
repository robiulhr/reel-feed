/**
 * The video players (a pool of YouTube players so the next Short is ready before you swipe),
 * the "how long did you watch" clock used for learning, and data saver.
 */
import { PlayerPool } from "./pool";
import { state } from "./store";
import { isSlowNetwork } from "./data";
import { els, showSpinner } from "./view";
import { nowSec } from "./dom";

export const playback = {
  playing: false,
  /** How the current Short was watched (turned into a learning signal when you move on). */
  watch: { playMs: 0, since: 0, maxT: 0, loops: 0, shownAt: 0, skipped: 0 },
  /** Smaller thumbnails and less preloading on slow connections. */
  dataSaver: false,
};

export function resetWatch() {
  playback.playing = false;
  playback.watch = { playMs: 0, since: 0, maxT: 0, loops: 0, shownAt: nowSec(), skipped: 0 };
}

export function computeDataSaver() {
  return state.dataSaver === "on" || (state.dataSaver === "auto" && isSlowNetwork());
}
export function poolSize() {
  const c = (navigator as any).connection;
  if (playback.dataSaver && c && ["slow-2g", "2g"].includes(c.effectiveType)) return 1; // no preloading at all
  // A phone gets 2 (this video + the next one): a third YouTube player costs a lot of its memory and speed
  const phone = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  return playback.dataSaver || phone ? 2 : 3;
}

/** Filled in by the feed: what to do when a video can't play (skip it) and when it starts. */
export const playerHooks = {
  onUnplayable: (_code: number) => {},
  onPlaying: () => {},
  onSoundBlocked: () => {},
  onSoundUnlocked: () => {},
  /** A video ended. Return true when the feed took care of it (went on, or stopped); false = play it again. */
  onVideoEnded: (): boolean => false,
};

export function stopClock() {
  const w = playback.watch;
  if (playback.playing && w.since) w.playMs += performance.now() - w.since;
  w.since = 0;
}

playback.dataSaver = computeDataSaver();
let warmed = false;
export const pool = new PlayerPool(
  els.players,
  {
    onPlaying() {
      // a Short that finishes loading (or carries on) while Home, a menu page, a channel or a long video is on top stays quiet
      if (document.querySelector("#home:not([hidden]), #panel:not([hidden]), #page:not([hidden]), #watch:not([hidden])"))
        return void pool.pause();
      // (again after buffering: keep counting from when it started)
      if (!warmed) {
        warmed = true;
        setTimeout(() => pool.warmUp(), 1500); // the video is on screen; now get the next ones ready
      }
      if (!playback.playing || !playback.watch.since) playback.watch.since = performance.now();
      playback.playing = true;
      els.poster.classList.add("gone");
      els.centerIcon.className = "center-icon";
      showSpinner(false);
      playerHooks.onPlaying();
    },
    onPaused() {
      stopClock();
      playback.playing = false;
    },
    onBuffering() {
      showSpinner(true);
    },
    onEnded() {
      // Loop like Shorts do (unless you chose Next or Stop). A replay is a strong "I like this" signal.
      stopClock();
      playback.watch.maxT = pool.duration();
      if (playerHooks.onVideoEnded()) return;
      playback.watch.loops++;
      pool.restart();
    },
    onError(code) {
      playerHooks.onUnplayable(code);
    },
    onSoundBlocked() {
      playerHooks.onSoundBlocked();
    },
    onTapThrough(on) {
      els.tap.style.pointerEvents = on ? "none" : ""; // the video's own player gets the taps
    },
    onSoundUnlocked() {
      playerHooks.onSoundUnlocked();
    },
  },
  poolSize(),
);
