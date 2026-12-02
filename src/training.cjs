"use strict";

const MAX_ACCURACY_M = 30;
const MAX_GAP_MS = 15000;
const MAX_SPEED_MPS = 12;
const SPLIT_M = 1000;

function initialTraining() {
  return {
    phase: "ready", visible: true, lastMs: null, lastFixMs: null, anchor: null,
    distanceM: 0, activeMs: 0, observedMs: 0, splits: [],
    quality: { acceptedPairs: 0, lowAccuracy: 0, gaps: 0, spikes: 0, invalid: 0, stale: 0 },
  };
}

function distanceMeters(a, b) {
  const radians = Math.PI / 180;
  const lat = Math.sin((b.lat - a.lat) * radians / 2);
  const lon = Math.sin((b.lon - a.lon) * radians / 2);
  const h = lat ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * lon ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function count(state, key) {
  return { ...state, quality: { ...state.quality, [key]: state.quality[key] + 1 } };
}

function addFix(state, fix) {
  if (!Number.isFinite(fix.lat) || Math.abs(fix.lat) > 90 ||
      !Number.isFinite(fix.lon) || Math.abs(fix.lon) > 180 ||
      !Number.isFinite(fix.accuracy) || fix.accuracy < 0) {
    return count({ ...state, anchor: null }, "invalid");
  }
  if (fix.accuracy > MAX_ACCURACY_M) return count({ ...state, anchor: null }, "lowAccuracy");
  const anchor = { lat: fix.lat, lon: fix.lon, at: fix.at };
  if (!state.anchor) return { ...state, anchor };
  const duration = fix.at - state.anchor.at;
  if (duration > MAX_GAP_MS) return count({ ...state, anchor }, "gaps");
  const meters = distanceMeters(state.anchor, anchor);
  if (meters > MAX_SPEED_MPS * duration / 1000) return count({ ...state, anchor: null }, "spikes");
  const distanceM = state.distanceM + meters;
  const splits = [...state.splits];
  for (let next = (splits.length + 1) * SPLIT_M; next <= distanceM; next += SPLIT_M) {
    const elapsedMs = state.observedMs + duration * (next - state.distanceM) / meters;
    const previous = splits.at(-1)?.elapsedMs ?? 0;
    splits.push({ distanceM: next, elapsedMs, durationMs: elapsedMs - previous });
  }
  return count({ ...state, anchor, distanceM, observedMs: state.observedMs + duration, splits }, "acceptedPairs");
}

function reduceTraining(state, event) {
  const { type, at } = event;
  if (!Number.isFinite(at) || state.phase === "finished") return state;
  if (type === "fix" && (state.phase !== "running" || !state.visible)) return state;
  if ((state.lastMs !== null && at < state.lastMs) || (type === "fix" && at === state.lastFixMs)) {
    return type === "fix" ? count(state, "stale") : state;
  }
  const elapsed = state.phase === "running" && state.visible ? at - state.lastMs : 0;
  const now = { ...state, lastMs: at, activeMs: state.activeMs + elapsed };
  switch (type) {
    case "start":
      return state.phase === "ready" && state.visible ? { ...now, phase: "running" } : state;
    case "pause":
      return state.phase === "running" ? { ...now, phase: "paused", anchor: null } : state;
    case "resume":
      return state.phase === "paused" && state.visible ? { ...now, phase: "running", anchor: null } : state;
    case "hide":
      return state.visible ? { ...now, visible: false, anchor: null } : state;
    case "show":
      return !state.visible ? { ...now, visible: true, anchor: null } : state;
    case "finish":
      return state.phase !== "ready" ? { ...now, phase: "finished", anchor: null } : state;
    case "fix":
      return addFix({ ...now, lastFixMs: at }, event);
    default:
      return state;
  }
}

function metrics(state) {
  return {
    distanceM: state.distanceM, activeMs: state.activeMs, observedMs: state.observedMs,
    speedKmh: state.observedMs > 0 ? state.distanceM * 3600 / state.observedMs : null,
    paceSecPerKm: state.distanceM > 0 ? state.observedMs / state.distanceM : null,
    splits: state.splits, quality: state.quality,
  };
}

module.exports = { initialTraining, reduceTraining, metrics };
